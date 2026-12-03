import assert from 'node:assert/strict'
import { MongoClient, ObjectId } from 'mongodb'
import { test } from 'node:test'

process.env.DOTENV_CONFIG_PATH = 'phase-062-test-env-does-not-exist'
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1'
process.env.BUILD_MODE = 'dev'
process.env.WEBSITE_DOMAIN_DEV = 'http://localhost:5173'

const { CONNECT_DB } = await import('./config/mongodb.js')
const { userModel } = await import('./models/userModel.js')
const { invitationModel } = await import('./models/invitationModel.js')
const { invitationController } = await import('./controllers/invitationController.js')
const { boardService } = await import('./services/boardService.js')
const userId = new ObjectId()
const inviteeId = new ObjectId()
const boardId = new ObjectId()
const email = 'fixture@example.test'
const useCollection = async (t, collection) => {
  t.mock.method(MongoClient.prototype, 'connect', async () => {})
  t.mock.method(MongoClient.prototype, 'db', () => ({ collection: () => collection }))
  await CONNECT_DB()
}

test('pending invitation index preflight leaves existing duplicate data untouched', async (t) => {
  let hasDuplicates = true
  let preflightFilter
  const indexes = []
  await useCollection(t, {
    aggregate: pipeline => {
      preflightFilter = pipeline[0].$match
      return { toArray: async () => hasDuplicates ? [{ count: 2 }] : [] }
    },
    createIndex: async (keys, options) => indexes.push({ keys, options })
  })
  await assert.rejects(async () => invitationModel.ensureIndexes?.(), { code: 'PENDING_INVITATION_DUPLICATES' })
  assert.deepEqual(indexes, [])
  hasDuplicates = false
  await invitationModel.ensureIndexes()
  assert.equal(indexes[0].options.unique, true)
  assert.deepEqual(indexes[0].keys, { inviteeId: 1, 'boardInvitation.boardId': 1 })
  assert.deepEqual(indexes[0].options.partialFilterExpression, {
    type: 'BOARD_INVITATION', 'boardInvitation.status': 'PENDING', _destroy: false
  })
  assert.deepEqual(preflightFilter, indexes[0].options.partialFilterExpression)
})

test('concurrent invitation attempts return the same ID and emit only the new invitation', async (t) => {
  const records = []
  const id = new ObjectId()
  const invitee = { _id: inviteeId, isActive: true, email }
  t.mock.method(userModel, 'findOneById', async () => ({ _id: userId, isActive: true }))
  t.mock.method(userModel, 'findOneByEmail', async () => invitee)
  t.mock.method(boardService, 'requireBoardAccess', async () => ({
    _id: boardId, title: 'Fixture board', ownerIds: [userId], memberIds: []
  }))
  await useCollection(t, {
    insertOne: async data => {
      const _id = new ObjectId()
      records.push({ ...data, _id })
      return { insertedId: _id }
    },
    findOne: async query => records.find(record => !query._id || record._id.equals(query._id)),
    findOneAndUpdate: async (query, update, options) => {
      assert.deepEqual(query, {
        inviteeId, 'boardInvitation.boardId': boardId,
        type: 'BOARD_INVITATION', 'boardInvitation.status': 'PENDING', _destroy: false
      })
      assert.equal(options.upsert, true)
      assert.equal(options.includeResultMetadata, true)
      if (records.length) {
        throw Object.assign(new Error('Concurrent unique index conflict'), { code: 11000 })
      }
      const value = { ...update.$setOnInsert, _id: id }
      records.push(value)
      return { value, lastErrorObject: { updatedExisting: false } }
    }
  })
  const emitted = []
  const io = { to: () => ({ emit: (_event, data) => emitted.push(data._id) }) }
  const send = async () => {
    const result = {}
    await invitationController.createNewBoardInvitation({
      jwtDecoded: { _id: userId.toString() },
      body: { boardId: boardId.toString(), inviteeEmail: email },
      app: { locals: { io } }
    }, {
      status(code) { result.code = code; return this },
      json(body) { result.id = body._id }
    })
    return result
  }
  const results = await Promise.all([send(), send()])
  assert.deepEqual(results.map(result => result.code).sort(), [200, 201])
  assert.deepEqual(results.map(result => result.id), [id, id])
  assert.deepEqual(emitted, [id])
  assert.equal(records.length, 1)
})
