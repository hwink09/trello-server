import { StatusCodes } from 'http-status-codes'

import { invitationService } from '#src/services/invitationService.js'
import { emitBoardInvitation } from '#src/sockets/inviteUserToBoardSocket.js'

// Tạo lời mời vào board và thông báo cho người nhận
const createNewBoardInvitation = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { invitation, created } = await invitationService.createNewBoardInvitation(userId, req.body)

  if (created) {
    emitBoardInvitation(req.app.locals.io, invitation)
  }
  res.status(created ? StatusCodes.CREATED : StatusCodes.OK).json(invitation)
}

// Lấy lời mời của người dùng
const getInvitations = async (req, res) => {
  const userId = req.jwtDecoded._id
  const invitations = await invitationService.getInvitations(userId)

  res.status(StatusCodes.OK).json(invitations)
}

// Trả lời lời mời vào board
const updateBoardInvitation = async (req, res) => {
  const userId = req.jwtDecoded._id
  const { invitationId } = req.params
  const { status } = req.body
  const updatedInvitation = await invitationService.updateBoardInvitation(userId, invitationId, status)

  res.status(StatusCodes.OK).json(updatedInvitation)
}

export const invitationController = {
  createNewBoardInvitation,
  getInvitations,
  updateBoardInvitation
}
