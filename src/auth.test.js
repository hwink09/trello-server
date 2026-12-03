import { expect, test, vi } from 'vitest'
import bcrypt from 'bcryptjs'

import { userValidation } from './validations/userValidation.js'
import { userService } from './services/userService.js'
import { userModel } from './models/userModel.js'
import { userController } from './controllers/userController.js'
import { userRoute } from './routes/v1/userRoute.js'
import { corsOptions } from './config/cors.js'
import { authMiddleware } from './middlewares/authMiddleware.js'
import { errorHandlingMiddleware } from './middlewares/errorHandlingMiddleware.js'
import { JwtProvider } from './providers/JwtProvider.js'

const email = 'fixture@example.test'
const ascii = 'Aa0' + 'x'.repeat(69)
const unicode = 'Aa0x' + '\u{1f680}'.repeat(17)
const tooLong = unicode + 'x'
const content = async (validate, body) =>
  new Promise(resolve => validate({ body }, {}, resolve))

test('registration and password change enforce the UTF-8 byte boundary', async () => {
  for (const value of [ascii, unicode]) {
    expect(await content(userValidation.createNew, { email, password: value })).toBe(undefined)
    expect(await content(userValidation.update, {
      current_password: tooLong, new_password: value
    })).toBe(undefined)
  }
  for (const value of [ascii + 'x', tooLong, 'Example123\ud800']) {
    expect((await content(userValidation.createNew, { email, password: value }))?.statusCode).toBe(422)
    expect((await content(userValidation.update, {
      current_password: tooLong, new_password: value
    }))?.statusCode).toBe(422)
  }
  expect(await content(userValidation.login, { email, password: tooLong })).toBe(undefined)
})

const failureBody = async (login) => {
  try {
    await login()
    expect.fail('Expected login to reject')
  } catch (error) {
    if (!error.statusCode) {
      throw error
    }
    let body
    errorHandlingMiddleware(error, {}, {
      status(code) {
        expect(code).toBe(error.statusCode)
        return this
      },
      json(value) { body = value }
    })
    return body
  }
}

test('failed login responses agree and only verified inactive credentials get the recovery code', async () => {
  const password = 'Fixture123'
  const hash = await bcrypt.hash(password, 8)
  let account
  vi.spyOn(userModel, 'findOneByEmail').mockImplementation(async () => account)
  const login = (value) => failureBody(() => userService.login({ email, password: value }))
  const generic = { statusCode: 406, message: 'Email or password is incorrect!' }

  expect(await login('Wrong123')).toEqual(generic)
  account = { email, password: hash, isActive: true }
  expect(await login('Wrong123')).toEqual(generic)
  account.isActive = false
  expect(await login('Wrong123')).toEqual(generic)
  expect(await login(password)).toEqual({
    statusCode: 406,
    message: 'Account is not active!',
    code: 'ACCOUNT_VERIFICATION_REQUIRED'
  })
  account._destroy = true
  expect(await login(password)).toEqual(generic)
})

const limiterResult = (handler, ip) => new Promise((resolve, reject) => {
  const headers = new Map()
  const request = { ip, headers: {}, app: { get: () => false } }
  const response = {
    headersSent: false,
    setHeader(name, value) { headers.set(name.toLowerCase(), value) },
    append(name, value) { headers.set(name.toLowerCase(), value); return this },
    status(status) { this.statusCode = status; return this },
    send(body) { resolve({ status: this.statusCode, body, headers }) }
  }
  handler(request, response, error => error ? reject(error) : resolve({ headers }))
})

test('login and registration have independent limits before validation', async () => {
  const ip = '192.0.2.15'
  for (const [path, limit] of [['/register', 10], ['/login', 30]]) {
    const route = userRoute.stack.find(layer => layer.route?.path === path).route
    expect(route.stack.length, path + ' should have a limiter before validation').toBe(3)
    const handler = route.stack[0].handle
    for (let request = 0; request < limit; request++) {
      expect((await limiterResult(handler, ip)).status).toBe(undefined)
    }
    const result = await limiterResult(handler, ip)
    expect(result.status).toBe(429)
    expect(result.body.statusCode).toBe(429)
    expect(Number(result.headers.get('retry-after')) > 0).toBeTruthy()
    expect((await limiterResult(handler, '192.0.2.16')).status).toBe(undefined)
  }
})

test('access, refresh, logout and CORS retain the local session contract', async () => {
  const _id = '0123456789abcdef01234567'
  const account = { _id, email, password: await bcrypt.hash(ascii, 8), isActive: true }
  vi.spyOn(userModel, 'findOneByEmail').mockImplementation(async () => account)
  vi.spyOn(userModel, 'findOneById').mockImplementation(async () => account)
  const access = (token) => new Promise(resolve => {
    authMiddleware.isAuthorized({ cookies: { accessToken: token } }, {}, resolve)
  })
  const cookies = []
  const response = {
    cookie(name, value, options) { cookies.push({ name, value, options }) },
    clearCookie(name, options) { cookies.push({ name, options }) },
    status(code) { this.statusCode = code; return this },
    sendStatus(code) { this.statusCode = code },
    json(body) { this.body = body }
  }

  await userController.login({ body: { email, password: ascii + 'legacy' } }, response)
  expect(response.statusCode).toBe(200)
  expect(response.body.accessToken).toBe(undefined)
  expect(response.body.refreshToken).toBe(undefined)
  expect(cookies.map(({ name, options }) => [name, options.path])).toEqual([
    ['accessToken', '/'], ['refreshToken', '/'], ['refreshToken', '/v1/users']
  ])
  expect(cookies.every(({ options }) =>
    options.httpOnly && options.secure === false && options.sameSite === 'lax')).toBeTruthy()
  expect((await access(undefined)).statusCode).toBe(401)
  expect(await access(cookies[0].value)).toBe(undefined)
  const expired = await JwtProvider.generateToken(
    { _id, email, purpose: 'access' }, process.env.ACCESS_TOKEN_SECRET_SIGNATURE, '-1s'
  )
  expect((await access(expired)).statusCode).toBe(410)
  await userController.refreshToken({ cookies: { refreshToken: cookies[2].value } }, response)
  expect(response.statusCode).toBe(204)
  expect(cookies.at(-1).options.path).toBe('/')
  await expect(userController.refreshToken({ cookies: {} }, response)).rejects.toMatchObject({ statusCode: 403 })
  expect(cookies.slice(-3).map(({ options }) => options.path)).toEqual(['/', '/', '/v1/users'])
  userController.logout({}, response)
  expect(cookies.slice(-3).map(({ options }) => options.path)).toEqual(['/', '/', '/v1/users'])
  const allowed = origin => new Promise(resolve => corsOptions.origin(origin,
    (error, value) => resolve(error?.statusCode ?? value)))
  expect(corsOptions.credentials).toBe(true)
  expect(await allowed('http://localhost:5173')).toBe(true)
  expect(await allowed('http://localhost:5174')).toBe(403)
})
