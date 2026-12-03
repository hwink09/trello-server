import { StatusCodes } from 'http-status-codes'
import Joi from 'joi'

import ApiError from '#src/utils/ApiError.js'
import {
  EMAIL_RULE,
  EMAIL_RULE_MESSAGE,
  PASSWORD_RULE,
  PASSWORD_RULE_MESSAGE
} from '#src/utils/validators.js'

// Giữ cách so khớp chữ hoa, chữ thường của địa chỉ đã lưu.
const existingEmail = Joi.string()
  .trim()
  .required()
  .pattern(EMAIL_RULE)
  .message(EMAIL_RULE_MESSAGE)
const mailbox = existingEmail
  .email({ tlds: { allow: false } })
  .messages({ 'string.email': EMAIL_RULE_MESSAGE })
const existingPassword = Joi.string()
  .pattern(PASSWORD_RULE)
  .messages({ 'string.pattern.base': PASSWORD_RULE_MESSAGE })

// Only new credentials use the byte limit. Existing hashes may come from longer inputs.
const newPassword = existingPassword.custom((value, helpers) => {
  if (/[\uD800-\uDFFF]/u.test(value)) {
    return helpers.error('password.unicode')
  }
  if (Buffer.byteLength(value, 'utf8') > 72) {
    return helpers.error('password.maxBytes')
  }
  return value
}).messages({
  'password.unicode': 'Password contains invalid Unicode.',
  'password.maxBytes': 'Password must be 72 UTF-8 bytes or fewer.'
})

const validateAuthBody = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.required().validateAsync(req.body, { abortEarly: false })
  } catch (error) {
    return next(
      new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, error.message, { cause: error })
    )
  }
  next()
}

const createNew = validateAuthBody(Joi.object({ email: mailbox, password: newPassword.required() }))
const resendVerificationEmail = validateAuthBody(Joi.object({ email: mailbox }))
const verifyAccount = validateAuthBody(
  Joi.object({
    email: existingEmail,
    token: Joi.string().required()
  })
)
const login = validateAuthBody(Joi.object({ email: existingEmail, password: existingPassword.required() }))

const update = async (req, res, next) => {
  const correctCondition = Joi.object({
    displayName: Joi.string().max(100).trim().strict(),
    current_password: existingPassword,
    new_password: newPassword
  })
    .and('current_password', 'new_password')
    .oxor('displayName', 'new_password')

  try {
    await correctCondition.validateAsync(req.body, { abortEarly: false })
    if (!req.file && Object.keys(req.body).length === 0) {
      return next(
        new ApiError(
          StatusCodes.UNPROCESSABLE_ENTITY,
          'No profile changes provided.'
        )
      )
    }
    next()
  } catch (error) {
    next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message))
  }
}

export const userValidation = {
  createNew,
  resendVerificationEmail,
  verifyAccount,
  login,
  update
}
