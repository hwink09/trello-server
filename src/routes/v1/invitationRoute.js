import express from 'express'

import { invitationValidation } from '#src/validations/invitationValidation.js'
import { invitationController } from '#src/controllers/invitationController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'

const Router = express.Router()

Router.route('/board')
  .post(
    authMiddleware.isAuthorized,
    invitationValidation.createNewBoardInvitation,
    invitationController.createNewBoardInvitation
  )

// Get invitation by user
Router.route('/')
  .get(authMiddleware.isAuthorized, invitationController.getInvitations)

// Update invitation status (accept/reject)
Router.route('/board/:invitationId')
  .put(authMiddleware.isAuthorized, invitationController.updateBoardInvitation)

export const invitationRoute = Router