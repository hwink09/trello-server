import { StatusCodes } from 'http-status-codes'
import Joi from 'joi'

import ApiError from '#src/utils/ApiError.js'
import { BOARD_INVITATION_STATUS } from '#src/utils/constants.js'
import { OBJECT_ID_RULE } from '#src/utils/validators.js'

const createNewBoardInvitation = async (req, res, next) => {
  const correctCondition = Joi.object({
    inviteeEmail: Joi.string().email({ tlds: { allow: false } }).required(),
    boardId: Joi.string().pattern(OBJECT_ID_RULE).required()
  })

  try {
    await correctCondition.validateAsync(req.body, { abortEarly: false })
    next()
  } catch (error) {
    next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message))
  }
}

const updateBoardInvitation = async (req, res, next) => {
  const schema = Joi.object({
    status: Joi.string().valid(BOARD_INVITATION_STATUS.ACCEPTED, BOARD_INVITATION_STATUS.REJECTED).required()
  })
  try {
    await schema.validateAsync(req.body)
    next()
  } catch (error) {
    next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, error.message))
  }
}

export const invitationValidation = {
  createNewBoardInvitation,
  updateBoardInvitation
}
