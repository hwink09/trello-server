import { StatusCodes } from 'http-status-codes'

import { WITH_TRANSACTION } from '#src/config/mongodb.js'
import { cardModel } from '#src/models/cardModel.js'
import { columnModel } from '#src/models/columnModel.js'
import { CloudinaryProvider } from '#src/providers/CloudinaryProvider.js'
import { boardService } from '#src/services/boardService.js'
import { userService } from '#src/services/userService.js'
import ApiError from '#src/utils/ApiError.js'

// Tìm card đang tồn tại theo ID
const requireCard = async (cardId, session) => {
  const card = await cardModel.findOneById(cardId, session)
  if (!card) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card not found')
  }
  return card
}

// Tạo card và thêm vào thứ tự của column
const createNew = (userId, reqBody) =>
  WITH_TRANSACTION(async (session) => {
    const column = await columnModel.findOneById(reqBody.columnId, session)
    if (!column || !column.boardId.equals(reqBody.boardId)) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Column not found on this board.')
    }
    await boardService.requireBoardAccess(userId, column.boardId, session)

    const { insertedId } = await cardModel.createNew(reqBody, session)
    const card = await requireCard(insertedId, session)
    await columnModel.pushCardOrderIds(card, session)
    return card
  })

const requireCardAccess = async (userId, cardId) => {
  const card = await requireCard(cardId)
  return boardService.requireBoardAccess(userId, card.boardId)
}

// Cập nhật nội dung, ảnh bìa, bình luận hoặc thành viên của card
const update = async (userId, cardId, reqBody, coverBuffer) => {
  const board = await requireCardAccess(userId, cardId)
  const { commentToAdd, incomingMemberInfo } = reqBody
  let updatedCard

  if (coverBuffer) {
    const { secure_url: cover } = await CloudinaryProvider.streamUpload(
      coverBuffer,
      'card_covers'
    )
    updatedCard = await cardModel.update(cardId, { cover, updatedAt: Date.now() })
  } else if (commentToAdd) {
    // Lấy danh tính và thông tin hiển thị của tác giả từ tài khoản đã xác thực.
    const user = await userService.getSession(userId)
    updatedCard = await cardModel.unshiftNewComment(cardId, {
      content: commentToAdd.content,
      commentedAt: Date.now(),
      userId,
      userEmail: user.email,
      userAvatar: user.avatar,
      userDisplayName: user.displayName
    })
  } else if (incomingMemberInfo) {
    if (
      ![...board.ownerIds, ...board.memberIds].some((id) =>
        id.equals(incomingMemberInfo.userId)
      )
    ) {
      throw new ApiError(
        StatusCodes.UNPROCESSABLE_ENTITY,
        'Card members must belong to the board.'
      )
    }
    updatedCard = await cardModel.updateMembers(cardId, incomingMemberInfo)
  } else {
    updatedCard = await cardModel.update(cardId, {
      ...reqBody,
      updatedAt: Date.now()
    })
  }

  if (!updatedCard) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card not found')
  }
  return updatedCard
}

// Xóa card và gỡ ID khỏi thứ tự của column
const deleteItem = (userId, cardId) =>
  WITH_TRANSACTION(async (session) => {
    const card = await requireCard(cardId, session)
    await boardService.requireBoardAccess(userId, card.boardId, session)
    await cardModel.deleteOneById(cardId, session)
    await columnModel.pullCardOrderId(card.columnId, card._id, session)
    return { deleteResult: 'Card deleted successfully!' }
  })

export const cardService = { createNew, requireCardAccess, update, deleteItem }
