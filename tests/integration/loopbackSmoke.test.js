import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { MongoClient, ObjectId } from 'mongodb'
import { afterEach, expect, test, vi } from 'vitest'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { Server } from 'socket.io'

import { corsOptions } from '#src/config/cors.js'
import { env } from '#src/config/environment.js'
import { errorHandlingMiddleware } from '#src/middlewares/errorHandlingMiddleware.js'
import { boardModel } from '#src/models/boardModel.js'
import { cardModel } from '#src/models/cardModel.js'
import { columnModel } from '#src/models/columnModel.js'
import { invitationModel } from '#src/models/invitationModel.js'
import { userModel } from '#src/models/userModel.js'
import { JwtProvider } from '#src/providers/JwtProvider.js'
import { CloudinaryProvider } from '#src/providers/CloudinaryProvider.js'
import { sendMailProvider } from '#src/providers/SendMailProvider.js'
import { APIs_V1 } from '#src/routes/v1/index.js'
import { authenticateInvitationSockets } from '#src/sockets/inviteUserToBoardSocket.js'

vi.mock('#src/providers/SendMailProvider.js', () => ({
  sendMailProvider: { sendMail: vi.fn() }
}))

const smoke = test.skipIf(process.env.TRELLO_LOOPBACK !== '1')
const origin = 'http://localhost:5173'
let listener
let io
const clients = []

async function start() {
  const app = express()
  app.set('query parser', 'extended')
  app.use(cookieParser(), cors(corsOptions), express.json())
  app.use((req, _res, next) => { req.body ??= {}; next() })
  app.use('/v1', APIs_V1)
  app.use(errorHandlingMiddleware)
  listener = createServer(app)
  io = new Server(listener, {
    cors: corsOptions,
    allowRequest: (req, callback) =>
      corsOptions.origin(req.headers.origin, (error, allowed) => callback(null, !error && allowed))
  })
  authenticateInvitationSockets(io)
  app.locals.io = io
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const base = `http://127.0.0.1:${listener.address().port}`
  const request = (path, { method = 'GET', body, cookie, requestOrigin = origin } = {}) =>
    fetch(base + '/v1' + path, {
      method,
      headers: {
        origin: requestOrigin,
        ...(cookie && { cookie }),
        ...(body && !(body instanceof FormData) && { 'content-type': 'application/json' })
      },
      body: body instanceof FormData ? body : body && JSON.stringify(body),
      signal: AbortSignal.timeout(3000)
    })
  return { base, request }
}

afterEach(async () => {
  for (const client of clients.splice(0)) {
    client.close()
  }
  listener?.closeAllConnections()
  await io?.close()
  io = undefined
  listener = undefined
})

const cookiePair = (response, name) => response.headers.getSetCookie()
  .map(line => line.split(';')[0])
  .find(pair => pair.startsWith(name + '=') && pair !== name + '=')

const accessCookie = async ({ _id, email }) => 'accessToken=' + await JwtProvider.generateToken(
  { _id: _id.toString(), email, purpose: 'access' }, env.ACCESS_TOKEN_SECRET_SIGNATURE, '30s'
)

function withTransactionFixture() {
  const session = { withTransaction: callback => callback() }
  vi.spyOn(MongoClient.prototype, 'withSession').mockImplementation(callback => callback(session))
  return session
}

smoke('real HTTP carries registration, verification, cookies, expiry, refresh, password change and logout', async () => {
  const email = 'fixture@example.test'
  const password = 'Fixture123'
  const nextPassword = 'Replacement456'
  const id = new ObjectId()
  let user
  let verificationToken
  vi.spyOn(userModel, 'findOneByEmail').mockImplementation(async value => value === email ? user : null)
  vi.spyOn(userModel, 'findOneById').mockImplementation(async value => id.equals(value) ? user : null)
  vi.spyOn(userModel, 'createNew').mockImplementation(async fields => {
    user = { ...fields, _id: id, isActive: false }
    return user
  })
  vi.spyOn(userModel, 'finishRegistrationEmail').mockResolvedValue()
  vi.spyOn(userModel, 'activate').mockImplementation(async (value, hash) => {
    if (value !== email || user.isActive || hash !== user.verifyToken) {
      return null
    }
    user.isActive = true
    return user
  })
  vi.spyOn(userModel, 'update').mockImplementation(async (_id, fields) => {
    Object.assign(user, fields)
    return user
  })
  vi.spyOn(sendMailProvider, 'sendMail').mockImplementation(async (_address, _subject, html) => {
    verificationToken = /[?&]token=([a-f\d-]+)/.exec(html)?.[1]
    expect(createHash('sha256').update(verificationToken).digest('hex')).toBe(user.verifyToken)
  })

  const { request } = await start()
  const credentials = { email, password }
  const login = (value = credentials) => request('/users/login', { method: 'POST', body: value })
  expect((await request('/status')).status).toBe(200)
  expect((await request('/status', { requestOrigin: 'https://other.example.test' })).status).toBe(403)
  expect((await request('/users/register', { method: 'POST', body: credentials })).status).toBe(201)
  expect(verificationToken).toBeTruthy()
  const inactive = await login()
  expect(inactive.status).toBe(406)
  expect(await inactive.json()).toMatchObject({ code: 'ACCOUNT_VERIFICATION_REQUIRED' })
  expect((await request('/users/verify', {
    method: 'PUT',
    body: { email, token: verificationToken }
  })).status).toBe(200)

  const signedIn = await login()
  expect(signedIn.status).toBe(200)
  expect(signedIn.headers.get('access-control-allow-origin')).toBe(origin)
  expect(signedIn.headers.get('access-control-allow-credentials')).toBe('true')
  expect(signedIn.headers.getSetCookie()).toEqual(expect.arrayContaining([
    expect.stringMatching(/^accessToken=.+; Path=\/;.*HttpOnly; SameSite=Lax/),
    expect.stringMatching(/^refreshToken=.+; Path=\/v1\/users;.*HttpOnly; SameSite=Lax/)
  ]))
  const access = cookiePair(signedIn, 'accessToken')
  const refresh = cookiePair(signedIn, 'refreshToken')
  expect(await (await request('/users/me', { cookie: access })).json()).toMatchObject({ email })
  const expired = await JwtProvider.generateToken(
    { _id: id.toString(), email, purpose: 'access' }, env.ACCESS_TOKEN_SECRET_SIGNATURE, -1
  )
  expect((await request('/users/me', { cookie: `accessToken=${expired}` })).status).toBe(410)
  const refreshed = await request('/users/refresh_token', { cookie: refresh })
  expect(refreshed.status).toBe(204)
  expect(cookiePair(refreshed, 'accessToken')).toBeTruthy()

  expect((await request('/users/update', {
    method: 'PUT',
    cookie: access,
    body: { current_password: password, new_password: nextPassword }
  })).status).toBe(200)
  expect((await login()).status).toBe(406)
  expect((await login({ email, password: nextPassword })).status).toBe(200)
  expect((await request('/users/refresh_token', { cookie: refresh })).status).toBe(204)
  const logout = await request('/users/logout', { method: 'DELETE', cookie: access })
  expect(logout.status).toBe(200)
  expect(logout.headers.getSetCookie()).toEqual(expect.arrayContaining([
    expect.stringMatching(/^accessToken=; Path=\//),
    expect.stringMatching(/^refreshToken=; Path=\/v1\/users;/)
  ]))
  expect((await request('/users/me')).status).toBe(401)
})

smoke('real WebSocket and polling streams deliver a REST invitation only to its recipient and recover by REST', async () => {
  const requireClient = createRequire(new URL('../../../trello-client/package.json', import.meta.url))
  const { io: connect } = requireClient('socket.io-client')
  const sender = { _id: new ObjectId(), email: 'sender@example.test', isActive: true }
  const recipient = { _id: new ObjectId(), email: 'recipient@example.test', isActive: true }
  const board = { _id: new ObjectId(), title: 'Fixture', ownerIds: [sender._id], memberIds: [] }
  const invitationId = new ObjectId()
  let stored
  withTransactionFixture()
  vi.spyOn(userModel, 'findOneById').mockImplementation(async id => sender._id.equals(id) ? sender : recipient)
  vi.spyOn(userModel, 'findOneByEmail').mockResolvedValue(recipient)
  vi.spyOn(boardModel, 'findOneById').mockResolvedValue(board)
  vi.spyOn(invitationModel, 'createNewBoardInvitation').mockImplementation(async input => {
    const created = !stored
    stored ??= { ...input, _id: invitationId, inviterId: sender._id, inviteeId: recipient._id }
    return { invitation: stored, created }
  })
  vi.spyOn(invitationModel, 'findByUser').mockImplementation(async id => recipient._id.equals(id) && stored
    ? [{ ...stored, inviter: [sender], invitee: [recipient], board: [board] }]
    : [])
  vi.spyOn(invitationModel, 'findOneById').mockImplementation(async () => stored)
  vi.spyOn(invitationModel, 'update').mockImplementation(async (_id, changes) => Object.assign(stored, changes))
  const grantAccess = vi.spyOn(boardModel, 'pushMembersIds').mockResolvedValue(board)

  const { base, request } = await start()
  const ownerCookie = await accessCookie(sender)
  const recipientCookie = await accessCookie(recipient)
  const socket = async (transport, cookie) => {
    const client = connect(base, {
      autoConnect: false,
      transports: [transport],
      reconnection: false,
      extraHeaders: { origin, ...(cookie && { cookie }) }
    })
    clients.push(client)
    const result = new Promise(resolve => {
      client.once('connect', () => resolve(null))
      client.once('connect_error', resolve)
    })
    client.connect()
    return { client, error: await result }
  }
  const ws = await socket('websocket', recipientCookie)
  const polling = await socket('polling', recipientCookie)
  const owner = await socket('websocket', ownerCookie)
  const anonymous = await socket('polling')
  expect([ws.error, polling.error, owner.error]).toEqual([null, null, null])
  expect(anonymous.error?.data?.code).toBe('SESSION_REQUIRED')
  const event = 'BE_USER_INVITED_TO_BOARD'
  const unicast = vi.fn()
  owner.client.on(event, unicast)
  const receive = [once(ws.client, event), once(polling.client, event)]
  const invite = () => request('/invitations/board', {
    method: 'POST', cookie: ownerCookie,
    body: { boardId: board._id.toString(), inviteeEmail: recipient.email }
  })
  expect((await invite()).status).toBe(201)
  for (const [invitation] of await Promise.all(receive)) {
    expect(invitation._id).toBe(invitationId.toString())
  }
  const duplicate = vi.fn()
  polling.client.on(event, duplicate)
  expect((await invite()).status).toBe(200)
  const flush = [once(owner.client, 'fixture-drained'), once(polling.client, 'fixture-drained')]
  io.emit('fixture-drained')
  await Promise.all(flush)
  expect(unicast).not.toHaveBeenCalled()
  expect(duplicate).not.toHaveBeenCalled()

  polling.client.disconnect()
  const reconnected = await socket('polling', recipientCookie)
  expect(reconnected.error).toBeNull()
  const list = await request('/invitations', { cookie: recipientCookie })
  expect(await list.json()).toMatchObject([{ _id: invitationId.toString() }])
  expect(await (await request('/invitations', { cookie: ownerCookie })).json()).toEqual([])
  const reply = cookie => request(`/invitations/board/${invitationId}`, {
    method: 'PUT', cookie, body: { status: 'ACCEPTED' }
  })
  expect((await reply(ownerCookie)).status).toBe(404)
  expect((await reply(recipientCookie)).status).toBe(200)
  expect((await reply(recipientCookie)).status).toBe(200)
  expect(grantAccess).toHaveBeenCalledOnce()
  expect(await (await request('/invitations', { cookie: recipientCookie })).json())
    .toMatchObject([{ boardInvitation: { status: 'ACCEPTED' } }])
})

smoke('board, column and card routes carry the CRUD, comment, permission and multipart contracts', async () => {
  const owner = { _id: new ObjectId(), email: 'owner@example.test', isActive: true }
  const visitor = { _id: new ObjectId(), email: 'visitor@example.test' }
  const board = { _id: new ObjectId(), ownerIds: [owner._id], memberIds: [] }
  const column = { _id: new ObjectId(), boardId: board._id, title: 'Fixture column' }
  const card = { _id: new ObjectId(), boardId: board._id, columnId: column._id, title: 'Fixture card' }
  const session = withTransactionFixture()
  vi.spyOn(userModel, 'findOneById').mockResolvedValue(owner)
  vi.spyOn(boardModel, 'createNew').mockResolvedValue({ insertedId: board._id })
  vi.spyOn(boardModel, 'findOneById').mockResolvedValue(board)
  vi.spyOn(boardModel, 'getBoards').mockResolvedValue({ boards: [board], totalBoards: 1 })
  vi.spyOn(boardModel, 'getDetails').mockResolvedValue({ ...board, columns: [column], cards: [card] })
  vi.spyOn(boardModel, 'pushColumnOrderIds').mockResolvedValue(board)
  const pullColumn = vi.spyOn(boardModel, 'pullColumnOrderIds').mockResolvedValue(board)
  vi.spyOn(columnModel, 'createNew').mockResolvedValue({ insertedId: column._id })
  vi.spyOn(columnModel, 'findOneById').mockResolvedValue(column)
  vi.spyOn(columnModel, 'update').mockImplementation(async (_id, changes) => Object.assign(column, changes))
  const addCard = vi.spyOn(columnModel, 'pushCardOrderIds').mockResolvedValue(column)
  const pullCard = vi.spyOn(columnModel, 'pullCardOrderId').mockResolvedValue(column)
  vi.spyOn(columnModel, 'deleteOneById').mockResolvedValue({ deletedCount: 1 })
  vi.spyOn(cardModel, 'createNew').mockResolvedValue({ insertedId: card._id })
  vi.spyOn(cardModel, 'findOneById').mockResolvedValue(card)
  vi.spyOn(cardModel, 'update').mockImplementation(async (_id, changes) => Object.assign(card, changes))
  vi.spyOn(cardModel, 'unshiftNewComment').mockImplementation(async (_id, comment) => ({
    ...card, comments: [comment]
  }))
  vi.spyOn(cardModel, 'deleteManyByColumnId').mockResolvedValue({ deletedCount: 0 })
  vi.spyOn(cardModel, 'deleteOneById').mockResolvedValue({ deletedCount: 1 })
  const cover = 'https://assets.example.test/fixture.png'
  const upload = vi.spyOn(CloudinaryProvider, 'streamUpload').mockResolvedValue({ secure_url: cover })
  const { request } = await start()
  const cookie = await accessCookie(owner)
  const visitorCookie = await accessCookie(visitor)
  const send = (path, method, body) => request(path, { method, body, cookie })

  expect((await send('/boards', 'POST', { title: 'Fixture board', description: 'Fixture board description', type: 'private' })).status).toBe(201)
  expect((await send('/boards?itemsPerPage=5&q%5Btitle%5D=fixture', 'GET')).status).toBe(200)
  expect((await send('/columns', 'POST', { boardId: board._id.toString(), title: column.title })).status).toBe(201)
  expect((await send(`/columns/${column._id}`, 'PUT', { title: 'Renamed column' })).status).toBe(200)
  expect((await send('/cards', 'POST', { boardId: board._id.toString(), columnId: column._id.toString(), title: card.title })).status).toBe(201)
  expect(addCard).toHaveBeenCalledExactlyOnceWith(card, session)
  expect(await (await send(`/boards/${board._id}`, 'GET')).json()).toMatchObject({
    columns: [{ title: 'Renamed column', cards: [{ _id: card._id.toString() }] }]
  })
  const cardPath = `/cards/${card._id}`
  expect((await send(cardPath, 'PUT', { title: 'Renamed card' })).status).toBe(200)
  const comment = await send(cardPath, 'PUT', { commentToAdd: { content: 'Fixture comment', userEmail: 'other@example.test' } })
  expect(await comment.json()).toMatchObject({ comments: [{ content: 'Fixture comment', userEmail: owner.email }] })
  expect((await request(cardPath, { method: 'PUT', cookie: visitorCookie, body: { title: 'Denied edit' } })).status).toBe(404)

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMuoAAAAASUVORK5CYII=', 'base64')
  const form = new FormData()
  form.append('cardCover', new Blob([png], { type: 'image/png' }), 'fixture.png')
  const covered = await send(cardPath, 'PUT', form)
  expect(await covered.json()).toMatchObject({ cover })
  expect(upload).toHaveBeenCalledExactlyOnceWith(png, 'card_covers')
  expect((await send(cardPath, 'DELETE')).status).toBe(200)
  expect(pullCard).toHaveBeenCalledExactlyOnceWith(column._id, card._id, session)
  expect((await send(`/columns/${column._id}`, 'DELETE')).status).toBe(200)
  expect(pullColumn).toHaveBeenCalledExactlyOnceWith(column, session)
})
