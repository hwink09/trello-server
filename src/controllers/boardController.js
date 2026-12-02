import { StatusCodes } from 'http-status-codes'

import { boardService } from '#src/services/boardService.js'

// Tạo board mới
const createNew = async (req, res) => {
  const userId = req.jwtDecoded._id
  const createdBoard = await boardService.createNew(userId, req.body)

  res.status(StatusCodes.CREATED).json(createdBoard)
}

// Lấy danh sách board của người dùng
const getBoards = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { page, itemsPerPage, queryFilter } = res.locals.boardSearch
  const result = await boardService.getBoards(userId, page, itemsPerPage, queryFilter)

  res.status(StatusCodes.OK).json(result)
}

// Lấy chi tiết board
const getDetails = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { id: boardId } = req.params
  const board = await boardService.getDetails(userId, boardId)

  res.status(StatusCodes.OK).json(board)
}

// Cập nhật thông tin board
const update = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { id: boardId } = req.params
  const updatedBoard = await boardService.update(userId, boardId, req.body)

  res.status(StatusCodes.OK).json(updatedBoard)
}

// Di chuyển card giữa hai column
const moveCardToDifferentColumn = async (req, res) => {
  const userId = req.jwtDecoded._id
  const result = await boardService.moveCardToDifferentColumn(userId, req.body)

  res.status(StatusCodes.OK).json(result)
}

export const boardController = {
  createNew,
  getBoards,
  getDetails,
  update,
  moveCardToDifferentColumn
}
