import express from 'express'

import { invitationController } from '#src/controllers/invitationController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'
import { validateObjectId } from '#src/utils/validators.js'
import { invitationValidation } from '#src/validations/invitationValidation.js'

const Router = express.Router()

Router.use(authMiddleware.isAuthorized)
Router.param('invitationId', validateObjectId)

// Tạo lời mời vào board
Router.post(
  '/board',
  invitationValidation.createNewBoardInvitation,
  invitationController.createNewBoardInvitation
)

// Lấy lời mời của người dùng hiện tại
Router.get('/', invitationController.getInvitations)

// Chấp nhận hoặc từ chối lời mời
Router.put(
  '/board/:invitationId',
  invitationValidation.updateBoardInvitation,
  invitationController.updateBoardInvitation
)

export const invitationRoute = Router
