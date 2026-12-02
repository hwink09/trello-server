import { StatusCodes } from 'http-status-codes'

import { WITH_TRANSACTION } from '#src/config/mongodb.js'
import { boardModel } from '#src/models/boardModel.js'
import { cardModel } from '#src/models/cardModel.js'
import { columnModel } from '#src/models/columnModel.js'
import ApiError from '#src/utils/ApiError.js'
import { slugify } from '#src/utils/formatters.js'

// Kiểm tra quyền owner hoặc member, kể cả với board công khai
const requireBoardAccess = async (userId, boardId, session) => {
  const board = await boardModel.findOneById(boardId, session)
  const actorId = String(userId).toLowerCase()
  if (!board || ![...board.ownerIds, ...board.memberIds].some((id) => String(id).toLowerCase() === actorId)) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Board not found')
  }
  return board
}

// Kiểm tra danh sách sắp xếp khớp với các bản ghi hiện tại
const validateOrder = (requested, actual) => {
  const ids = new Set(requested.map((id) => id.toLowerCase()))
  if (ids.size !== requested.length || ids.size !== actual.length || !actual.every((id) => ids.has(id))) {
    throw new ApiError(StatusCodes.CONFLICT, 'The board order changed. Please try again.')
  }
}

// Tạo board với người dùng hiện tại làm owner
const createNew = async (userId, reqBody) => {
  const slug = slugify(reqBody.title)
  const { insertedId } = await boardModel.createNew(userId, {
    ...reqBody,
    slug: slug.length >= 3 ? slug : 'board'
  })
  return boardModel.findOneById(insertedId)
}

// Lấy danh sách board theo quyền truy cập, từ khóa và phân trang
const getBoards = (userId, page, itemsPerPage, queryFilter) =>
  boardModel.getBoards(userId, page, itemsPerPage, queryFilter)

// Lấy chi tiết board và gắn card vào column tương ứng
const getDetails = async (userId, boardId) => {
  const board = await boardModel.getDetails(userId, boardId)
  if (!board) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Board not found')
  }

  const { cards, ...boardDetails } = board
  return {
    ...boardDetails,
    columns: boardDetails.columns.map((column) => ({
      ...column,
      cards: cards.filter((card) => card.columnId.equals(column._id))
    }))
  }
}

// Cập nhật board và giới hạn quyền đổi chế độ hiển thị cho owner
const update = (userId, boardId, reqBody) => WITH_TRANSACTION(async (session) => {
  const board = await requireBoardAccess(userId, boardId, session)
  if (
    reqBody.type !== undefined &&
    !board.ownerIds.some((id) => String(id).toLowerCase() === String(userId).toLowerCase())
  ) {
    throw new ApiError(StatusCodes.FORBIDDEN, 'Only a board owner can change visibility.')
  }
  if (reqBody.columnOrderIds) {
    validateOrder(reqBody.columnOrderIds, await columnModel.findIdsByBoard(boardId, session))
  }
  return boardModel.update(boardId, { ...reqBody, updatedAt: Date.now() }, session)
})

// Di chuyển card và cập nhật thứ tự của hai column cùng lúc
const moveCardToDifferentColumn = (userId, reqBody) => WITH_TRANSACTION(async (session) => {
  const { prevColumnId, nextColumnId, currentCardId, prevCardOrderIds, nextCardOrderIds } = reqBody
  const source = await columnModel.findOneById(prevColumnId, session)
  const target = await columnModel.findOneById(nextColumnId, session)
  if (!source || !target || !source.boardId.equals(target.boardId) || source._id.equals(target._id)) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Columns not found on the same board.')
  }
  await requireBoardAccess(userId, source.boardId, session)
  const card = await cardModel.findOneById(currentCardId, session)
  if (!card || !card.boardId.equals(source.boardId) || !card.columnId.equals(source._id)) {
    throw new ApiError(StatusCodes.CONFLICT, 'The card has moved or was deleted. Please try again.')
  }

  // Cả hai thứ tự phải khớp với các card trong DB sau khi chuyển card.
  const cardId = card._id.toString()
  const sourceIds = await cardModel.findIdsByColumn(source._id, session)
  const targetIds = await cardModel.findIdsByColumn(target._id, session)
  validateOrder(prevCardOrderIds, sourceIds.filter((id) => id !== cardId))
  validateOrder(nextCardOrderIds, [...targetIds, cardId])

  const updatedAt = Date.now()
  await columnModel.update(source._id, { cardOrderIds: prevCardOrderIds, updatedAt }, session)
  await columnModel.update(target._id, { cardOrderIds: nextCardOrderIds, updatedAt }, session)
  await cardModel.update(card._id, { columnId: target._id, updatedAt }, session)
  return { updateResult: 'Successfully' }
})

export const boardService = {
  requireBoardAccess,
  validateOrder,
  createNew,
  getBoards,
  getDetails,
  update,
  moveCardToDifferentColumn
}
