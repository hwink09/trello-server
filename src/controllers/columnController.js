import { StatusCodes } from 'http-status-codes'

import { columnService } from '#src/services/columnService.js'

// Tạo column mới
const createNew = async (req, res) => {
  const userId = req.jwtDecoded._id
  const createdColumn = await columnService.createNew(userId, req.body)

  res.status(StatusCodes.CREATED).json(createdColumn)
}

// Cập nhật column
const update = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { id: columnId } = req.params
  const updatedColumn = await columnService.update(userId, columnId, req.body)

  res.status(StatusCodes.OK).json(updatedColumn)
}

// Xóa column và các card bên trong
const deleteItem = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { id: columnId } = req.params
  const result = await columnService.deleteItem(userId, columnId)

  res.status(StatusCodes.OK).json(result)
}

export const columnController = {
  createNew,
  update,
  deleteItem
}
