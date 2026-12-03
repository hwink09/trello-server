import { MongoClient, ObjectId } from 'mongodb'
import { expect, test, vi } from 'vitest'

import { boardModel } from '#src/models/boardModel.js'
import { cardModel } from '#src/models/cardModel.js'
import { columnModel } from '#src/models/columnModel.js'
import { boardService } from '#src/services/boardService.js'
import { columnService } from '#src/services/columnService.js'

function fixture() {
  const userId = new ObjectId()
  const boardId = new ObjectId()
  const source = { _id: new ObjectId(), boardId }
  const target = { _id: new ObjectId(), boardId }
  const card = { _id: new ObjectId(), boardId, columnId: source._id }
  const targetCardId = new ObjectId().toString()
  const session = { withTransaction: vi.fn(callback => callback()) }
  vi.spyOn(MongoClient.prototype, 'withSession').mockImplementation(callback => callback(session))
  vi.spyOn(boardModel, 'findOneById').mockResolvedValue({ ownerIds: [userId], memberIds: [] })
  vi.spyOn(columnModel, 'findOneById').mockImplementation(async id =>
    source._id.equals(id) ? source : target)
  vi.spyOn(cardModel, 'findOneById').mockResolvedValue(card)
  const membership = vi.spyOn(cardModel, 'findIdsByColumn').mockImplementation(async id =>
    source._id.equals(id) ? [card._id.toString()] : [targetCardId])
  const updateColumn = vi.spyOn(columnModel, 'update').mockResolvedValue({})
  const updateCard = vi.spyOn(cardModel, 'update').mockResolvedValue({})
  const move = {
    currentCardId: card._id.toString(),
    prevColumnId: source._id.toString(),
    prevCardOrderIds: [],
    nextColumnId: target._id.toString(),
    nextCardOrderIds: [card._id.toString(), targetCardId]
  }
  return { session, userId, source, target, card, move, membership, updateColumn, updateCard }
}

test('cross-column moves validate both membership sets before writing and use one transaction', async () => {
  const f = fixture()
  await expect(boardService.moveCardToDifferentColumn(f.userId, {
    ...f.move, nextCardOrderIds: [f.move.currentCardId]
  })).rejects.toMatchObject({ statusCode: 409 })
  expect(f.updateColumn).not.toHaveBeenCalled()
  expect(f.updateCard).not.toHaveBeenCalled()

  await expect(boardService.moveCardToDifferentColumn(f.userId, f.move)).resolves.toEqual({
    updateResult: 'Successfully'
  })
  const timestamp = expect.any(Number)
  expect(f.updateColumn).toHaveBeenNthCalledWith(1, f.source._id, {
    cardOrderIds: [], updatedAt: timestamp
  }, f.session)
  expect(f.updateColumn).toHaveBeenNthCalledWith(2, f.target._id, {
    cardOrderIds: f.move.nextCardOrderIds, updatedAt: timestamp
  }, f.session)
  expect(f.updateCard).toHaveBeenCalledExactlyOnceWith(f.card._id, {
    columnId: f.target._id, updatedAt: timestamp
  }, f.session)
  expect(f.session.withTransaction).toHaveBeenCalledTimes(2)
})

test('an old same-column order conflicts after a card moves out', async () => {
  const f = fixture()
  f.membership.mockResolvedValueOnce([])
  await expect(columnService.update(f.userId, f.source._id, {
    cardOrderIds: [f.move.currentCardId]
  })).rejects.toMatchObject({ statusCode: 409 })
  expect(f.updateColumn).not.toHaveBeenCalled()
})

test('a failed column write propagates without attempting the final card write', async () => {
  const f = fixture()
  f.updateColumn.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('fixture write failed'))
  await expect(boardService.moveCardToDifferentColumn(f.userId, f.move)).rejects.toThrow('fixture write failed')
  expect(f.updateColumn).toHaveBeenCalledTimes(2)
  expect(f.updateCard).not.toHaveBeenCalled()
})
