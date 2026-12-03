import { StatusCodes } from 'http-status-codes'

import { WITH_TRANSACTION } from '#src/config/mongodb.js'
import { boardModel } from '#src/models/boardModel.js'
import { invitationModel } from '#src/models/invitationModel.js'
import { userModel } from '#src/models/userModel.js'
import { boardService } from '#src/services/boardService.js'
import ApiError from '#src/utils/ApiError.js'
import { BOARD_INVITATION_STATUS, INVITATION_TYPES } from '#src/utils/constants.js'
import { pickUser } from '#src/utils/formatters.js'

// Tạo lời mời cho người dùng chưa tham gia board
const createNewBoardInvitation = async (inviterId, { inviteeEmail, boardId }) => {
  const inviter = await userModel.findOneById(inviterId)
  const invitee = await userModel.findOneByEmail(inviteeEmail)
  const board = await boardService.requireBoardAccess(inviterId, boardId)

  if (
    !inviter?.isActive ||
    inviter._destroy ||
    !invitee?.isActive ||
    invitee._destroy
  ) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Inviter, Invitee or Board not found.')
  }

  if ([...board.ownerIds, ...board.memberIds].some((id) => id.equals(invitee._id))) {
    throw new ApiError(
      StatusCodes.CONFLICT,
      'This user already belongs to the board.'
    )
  }

  const { invitation, created } = await invitationModel.createNewBoardInvitation({
    inviterId,
    inviteeId: invitee._id.toString(),
    type: INVITATION_TYPES.BOARD_INVITATION,
    boardInvitation: {
      boardId: board._id.toString(),
      status: BOARD_INVITATION_STATUS.PENDING
    }
  })
  const originalInviter = invitation.inviterId.equals(inviter._id)
    ? inviter
    : await userModel.findOneById(invitation.inviterId)

  return {
    created,
    invitation: {
      ...invitation,
      inviter: pickUser(originalInviter),
      invitee: pickUser(invitee),
      board: { _id: board._id, title: board.title }
    }
  }
}

// Lấy lời mời của người nhận kèm thông tin người dùng và board
const getInvitations = async (userId) => {
  const invitations = await invitationModel.findByUser(userId)
  return invitations.map((invitation) => ({
    ...invitation,
    inviter: invitation.inviter[0] || {},
    invitee: invitation.invitee[0] || {},
    board: invitation.board[0] || {}
  }))
}

// Lưu câu trả lời của người nhận và cấp quyền khi họ chấp nhận
const updateBoardInvitation = (userId, invitationId, status) =>
  WITH_TRANSACTION(async (session) => {
    const invitation = await invitationModel.findOneById(invitationId, session)
    if (
      invitation?.type !== INVITATION_TYPES.BOARD_INVITATION ||
      !invitation.inviteeId.equals(userId)
    ) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Invitation not found.')
    }
    if (invitation.boardInvitation.status === status) {
      return invitation
    }
    if (invitation.boardInvitation.status !== BOARD_INVITATION_STATUS.PENDING) {
      throw new ApiError(
        StatusCodes.CONFLICT,
        'This invitation has already been answered.'
      )
    }

    // Kiểm tra lại quyền của người gửi trước khi thêm thành viên vào board.
    if (status === BOARD_INVITATION_STATUS.ACCEPTED) {
      const { boardId } = invitation.boardInvitation
      await boardService.requireBoardAccess(
        invitation.inviterId.toString(),
        boardId,
        session
      )
      const board = await boardModel.pushMembersIds(boardId, userId, session)
      if (!board) {
        throw new ApiError(StatusCodes.NOT_FOUND, 'Board not found.')
      }
    }

    return invitationModel.update(
      invitationId,
      {
        boardInvitation: { ...invitation.boardInvitation, status },
        updatedAt: Date.now()
      },
      session
    )
  })

export const invitationService = {
  createNewBoardInvitation,
  getInvitations,
  updateBoardInvitation
}
