import { MongoClient, ObjectId } from 'mongodb'
import { expect, test, vi } from 'vitest'

import { CONNECT_DB } from '#src/config/mongodb.js'
import { boardController } from '#src/controllers/boardController.js'
import { boardValidation } from '#src/validations/boardValidation.js'

test('filtered pages keep the accepted bounds and use a unique tiebreaker before pagination', async () => {
  const userId = new ObjectId()
  const boards = [{ _id: new ObjectId(), title: 'Team [A]' }]
  const aggregate = vi.fn(() => ({
    toArray: async () => [{ queryBoards: boards, queryTotalBoard: [{ countedAllBoards: 11 }] }]
  }))
  vi.spyOn(MongoClient.prototype, 'connect').mockResolvedValue()
  vi.spyOn(MongoClient.prototype, 'db').mockReturnValue({ collection: () => ({ aggregate }) })
  await CONNECT_DB()

  const req = {
    query: { page: '02', itemsPerPage: '05', q: { title: 'Team [A]' } },
    jwtDecoded: { _id: userId.toString() }
  }
  const res = { locals: {} }
  res.status = vi.fn(() => res)
  res.json = vi.fn()
  const next = vi.fn()
  boardValidation.getBoards(req, res, next)
  expect(next).toHaveBeenCalledOnce()
  await boardController.getBoards(req, res)

  const [pipeline] = aggregate.mock.calls[0]
  expect(pipeline[0].$match.$and).toContainEqual({ title: { $regex: 'Team \\[A\\]', $options: 'i' } })
  expect(pipeline[1]).toEqual({ $sort: { title: 1, _id: 1 } })
  expect(pipeline[2].$facet.queryBoards).toEqual([{ $skip: 5 }, { $limit: 5 }])
  expect(res.status).toHaveBeenCalledWith(200)
  expect(res.json).toHaveBeenCalledWith({ boards, totalBoards: 11 })
})
