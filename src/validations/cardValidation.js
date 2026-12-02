import { StatusCodes } from 'http-status-codes'
import Joi from 'joi'

import ApiError from '#src/utils/ApiError.js'
import { CARD_MEMBERS_ACTION } from '#src/utils/constants.js'
import { OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE } from '#src/utils/validators.js'

const createNew = async (req, res, next) => {
  const correctCondition = Joi.object({
    boardId: Joi.string()
      .required()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),
    columnId: Joi.string()
      .required()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),
    title: Joi.string().required().min(3).max(50).trim().strict()
  })

  try {
    await correctCondition.validateAsync(req.body, { abortEarly: false })
    next()
  } catch (error) {
    next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message))
  }
}

const update = async (req, res, next) => {
  const correctCondition = Joi.object({
    title: Joi.string().min(3).max(50).trim().strict(),
    description: Joi.string().allow('').max(20_000),
    commentToAdd: Joi.object({
      content: Joi.string().trim().min(1).max(10_000).required()
    }).unknown(),
    incomingMemberInfo: Joi.object({
      userId: Joi.string().pattern(OBJECT_ID_RULE).required(),
      action: Joi.string().valid(...Object.values(CARD_MEMBERS_ACTION)).required()
    })
  }).oxor('title', 'description', 'commentToAdd', 'incomingMemberInfo')

  try {
    req.body = await correctCondition.min(req.file ? 0 : 1).max(req.file ? 0 : 1)
      .validateAsync(req.body, { abortEarly: false })
    next()
  } catch (error) {
    next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message))
  }
}

export const cardValidation = {
  createNew,
  update
}
