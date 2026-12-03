import { MongoClient, ObjectId } from 'mongodb'
import { expect, test, vi } from 'vitest'

import { CONNECT_DB } from '#src/config/mongodb.js'
import { userModel } from '#src/models/userModel.js'
import { invitationModel } from '#src/models/invitationModel.js'
import { invitationController } from '#src/controllers/invitationController.js'
import { boardService } from '#src/services/boardService.js'
const userId = new ObjectId()
const inviteeId = new ObjectId()
const boardId = new ObjectId()
const email = 'fixture@example.test'
const useCollection = async (collection) => {
  vi.spyOn(MongoClient.prototype, 'connect').mockImplementation(async () => {})
  vi.spyOn(MongoClient.prototype, 'db').mockImplementation(() => ({ collection: () => collection }))
  await CONNECT_DB()
}

test('pending invitation index preflight leaves existing duplicate data untouched', async () => {
  let hasDuplicates = true
  let preflightFilter
  const indexes = []
  await useCollection({
    aggregate: pipeline => {
      preflightFilter = pipeline[0].$match
      return { toArray: async () => hasDuplicates ? [{ count: 2 }] : [] }
    },
    createIndex: async (keys, options) => indexes.push({ keys, options })
  })
  await expect((async () => invitationModel.ensureIndexes?.())()).rejects.toMatchObject({ code: 'PENDING_INVITATION_DUPLICATES' })
  expect(indexes).toEqual([])
  hasDuplicates = false
  await invitationModel.ensureIndexes()
  expect(indexes[0].options.unique).toBe(true)
  expect(indexes[0].keys).toEqual({ inviteeId: 1, 'boardInvitation.boardId': 1 })
  expect(indexes[0].options.partialFilterExpression).toEqual({
    type: 'BOARD_INVITATION', 'boardInvitation.status': 'PENDING', _destroy: false
  })
  expect(preflightFilter).toEqual(indexes[0].options.partialFilterExpression)
})

test('concurrent invitation attempts return the same ID and emit only the new invitation', async () => {
  const records = []
  const id = new ObjectId()
  const invitee = { _id: inviteeId, isActive: true, email }
  vi.spyOn(userModel, 'findOneById').mockImplementation(async () => ({ _id: userId, isActive: true }))
  vi.spyOn(userModel, 'findOneByEmail').mockImplementation(async () => invitee)
  vi.spyOn(boardService, 'requireBoardAccess').mockImplementation(async () => ({
    _id: boardId, title: 'Fixture board', ownerIds: [userId], memberIds: []
  }))
  await useCollection({
    insertOne: async data => {
      const _id = new ObjectId()
      records.push({ ...data, _id })
      return { insertedId: _id }
    },
    findOne: async query => records.find(record => !query._id || record._id.equals(query._id)),
    findOneAndUpdate: async (query, update, options) => {
      expect(query).toEqual({
        inviteeId, 'boardInvitation.boardId': boardId,
        type: 'BOARD_INVITATION', 'boardInvitation.status': 'PENDING', _destroy: false
      })
      expect(options.upsert).toBe(true)
      expect(options.includeResultMetadata).toBe(true)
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
  expect(results.map(result => result.code).sort()).toEqual([200, 201])
  expect(results.map(result => result.id)).toEqual([id, id])
  expect(emitted).toEqual([id])
  expect(records.length).toBe(1)
})
