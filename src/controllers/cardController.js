import { StatusCodes } from 'http-status-codes'

import { cardService } from '#src/services/cardService.js'

// Tạo card mới
const createNew = async (req, res) => {
  const userId = req.jwtDecoded._id
  const createdCard = await cardService.createNew(userId, req.body)

  res.status(StatusCodes.CREATED).json(createdCard)
}

// Cập nhật card
const update = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { id: cardId } = req.params
  const updatedCard = await cardService.update(userId, cardId, req.body, req.file?.buffer)

  res.status(StatusCodes.OK).json(updatedCard)
}

// Xóa card
const deleteItem = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { id: cardId } = req.params
  const result = await cardService.deleteItem(userId, cardId)

  res.status(StatusCodes.OK).json(result)
}

export const cardController = { createNew, update, deleteItem }
