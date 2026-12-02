import { StatusCodes } from 'http-status-codes'

import { WITH_TRANSACTION } from '#src/config/mongodb.js'
import { boardModel } from '#src/models/boardModel.js'
import { cardModel } from '#src/models/cardModel.js'
import { columnModel } from '#src/models/columnModel.js'
import { boardService } from '#src/services/boardService.js'
import ApiError from '#src/utils/ApiError.js'

// Tạo column và thêm vào thứ tự của board
const createNew = (userId, reqBody) =>
  WITH_TRANSACTION(async (session) => {
    await boardService.requireBoardAccess(userId, reqBody.boardId, session)
    const { insertedId } = await columnModel.createNew(reqBody, session)
    const column = await columnModel.findOneById(insertedId, session)

    await boardModel.pushColumnOrderIds(column, session)
    return { ...column, cards: [] }
  })

// Cập nhật column và kiểm tra thứ tự card khi có thay đổi
const update = (userId, columnId, reqBody) =>
  WITH_TRANSACTION(async (session) => {
    const column = await columnModel.findOneById(columnId, session)
    if (!column) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Column not found')
    }
    await boardService.requireBoardAccess(userId, column.boardId, session)
    if (reqBody.cardOrderIds) {
      boardService.validateOrder(
        reqBody.cardOrderIds,
        await cardModel.findIdsByColumn(columnId, session)
      )
    }
    return columnModel.update(
      columnId,
      { ...reqBody, updatedAt: Date.now() },
      session
    )
  })

// Xóa column, các card bên trong và ID trong thứ tự của board
const deleteItem = (userId, columnId) =>
  WITH_TRANSACTION(async (session) => {
    const column = await columnModel.findOneById(columnId, session)
    if (!column) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Column not found')
    }
    await boardService.requireBoardAccess(userId, column.boardId, session)

    await columnModel.deleteOneById(columnId, session)
    await cardModel.deleteManyByColumnId(columnId, session)
    await boardModel.pullColumnOrderIds(column, session)
    return { deleteResult: 'Column and its Cards deleted successfully!' }
  })

export const columnService = { createNew, update, deleteItem }
