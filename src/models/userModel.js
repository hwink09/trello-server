import Joi from 'joi'
import { ObjectId } from 'mongodb'

import { GET_DB } from '#src/config/mongodb.js'
import { EMAIL_VERIFICATION, USER_ROLES } from '#src/utils/constants.js'
import { EMAIL_RULE, EMAIL_RULE_MESSAGE } from '#src/utils/validators.js'

// Define Collection (name & schema)
const USER_COLLECTION_NAME = 'users'
const resendTokenLimit = Math.ceil(EMAIL_VERIFICATION.TOKEN_TTL_MS / EMAIL_VERIFICATION.RESEND_WINDOW_MS)
  * EMAIL_VERIFICATION.MAX_RESENDS
const USER_COLLECTION_SCHEMA = Joi.object({
  email: Joi.string().required().pattern(EMAIL_RULE).message(EMAIL_RULE_MESSAGE),
  password: Joi.string().required(),
  // username cắt ra từ email sẽ có khả năng không unique bởi vì sẽ có những tên email trùng nhau nhưng từ những nhà cung cấp khác nhau
  username: Joi.string().required().trim().strict(),
  displayName: Joi.string().required().trim().strict(),
  avatar: Joi.string().default(null),
  role: Joi.string()
    .valid(...Object.values(USER_ROLES))
    .default(USER_ROLES.CLIENT),

  isActive: Joi.boolean().default(false),
  verifyToken: Joi.string(),
  verifyTokenExpiresAt: Joi.date(),
  verificationEmailPendingUntil: Joi.date(),
  verificationResendAttempts: Joi.array().items(Joi.date()).max(EMAIL_VERIFICATION.MAX_RESENDS),
  verificationResendTokens: Joi.array().items(Joi.object({
    hash: Joi.string().required(),
    expiresAt: Joi.date().required()
  })).max(resendTokenLimit),

  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})

const PRIVATE_FIELDS_PROJECTION = {
  password: 0,
  verifyToken: 0,
  verifyTokenExpiresAt: 0,
  verificationEmailSentAt: 0, // Dữ liệu từ phiên bản trước.
  verificationEmailPendingUntil: 0,
  verificationResendAttempts: 0,
  verificationResendTokens: 0
}
// Cho phép đổi mật khẩu qua update(), giữ các trường xác minh nội bộ.
const INVALID_UPDATE_FIELDS = [
  '_id', 'email', 'username', 'createdAt', 'isActive',
  ...Object.keys(PRIVATE_FIELDS_PROJECTION).filter((field) => field !== 'password')
]
const eligibleForVerification = { isActive: { $ne: true }, _destroy: { $ne: true } }
const lastResendIndex = EMAIL_VERIFICATION.MAX_RESENDS - 1

const ensureIndexes = () => GET_DB()
  .collection(USER_COLLECTION_NAME)
  .createIndex({ email: 1 }, { unique: true })

const validateBeforeCreate = async (data) => {
  return await USER_COLLECTION_SCHEMA.validateAsync(data, {
    abortEarly: false
  })
}

const createNew = async (data) => {
  const validData = await validateBeforeCreate(data)
  const { insertedId } = await GET_DB()
    .collection(USER_COLLECTION_NAME)
    .insertOne(validData)
  return { ...validData, _id: insertedId }
}

const activate = (email, verifyToken) => GET_DB()
  .collection(USER_COLLECTION_NAME)
  .findOneAndUpdate(
    {
      email,
      ...eligibleForVerification,
      $or: [
        { verifyToken, verifyTokenExpiresAt: { $gt: new Date() } },
        { verificationResendTokens: { $elemMatch: { hash: verifyToken, expiresAt: { $gt: new Date() } } } }
      ]
    },
    {
      $set: { isActive: true },
      $unset: {
        verifyToken: '',
        verifyTokenExpiresAt: '',
        verificationEmailSentAt: '',
        verificationEmailPendingUntil: '',
        verificationResendAttempts: '',
        verificationResendTokens: ''
      }
    },
    { returnDocument: 'after' }
  )

const reserveVerificationResend = (email, now, token) => {
  const cooldownStart = new Date(now.getTime() - EMAIL_VERIFICATION.RESEND_COOLDOWN_MS)
  const windowStart = new Date(now.getTime() - EMAIL_VERIFICATION.RESEND_WINDOW_MS)

  // Khi đủ năm lần thử, phần tử đầu tiên là lần cũ nhất trong năm lần gần đây.
  return GET_DB().collection(USER_COLLECTION_NAME).findOneAndUpdate(
    {
      email,
      ...eligibleForVerification,
      verificationEmailPendingUntil: { $not: { $gt: now } },
      verificationEmailSentAt: { $not: { $gt: cooldownStart } },
      verificationResendAttempts: { $not: { $gt: cooldownStart } },
      $or: [
        { [`verificationResendAttempts.${lastResendIndex}`]: { $exists: false } },
        { 'verificationResendAttempts.0': { $lte: windowStart } }
      ]
    },
    {
      $push: {
        verificationResendAttempts: { $each: [now], $slice: -EMAIL_VERIFICATION.MAX_RESENDS },
        // The cooldown and hourly limit bound the count of candidates within the token lifetime.
        verificationResendTokens: { $each: [token], $slice: -resendTokenLimit }
      },
      $unset: { verificationEmailPendingUntil: '', verificationEmailSentAt: '' }
    },
    { projection: { email: 1, username: 1 }, returnDocument: 'after' }
  )
}

const finishRegistrationEmail = (userId, pendingUntil, sent) => GET_DB()
  .collection(USER_COLLECTION_NAME)
  .updateOne(
    { _id: userId, ...eligibleForVerification, verificationEmailPendingUntil: pendingUntil },
    sent
      ? { $set: { verificationEmailPendingUntil: new Date(Date.now() + EMAIL_VERIFICATION.RESEND_COOLDOWN_MS) } }
      : { $unset: { verificationEmailPendingUntil: '' } }
  )

// Chỉ lần gửi lại mới nhất được thay token.
const replaceVerificationToken = (userId, attempt, tokenFields) => GET_DB()
  .collection(USER_COLLECTION_NAME)
  .updateOne(
    {
      _id: userId,
      ...eligibleForVerification,
      $expr: { $eq: [{ $arrayElemAt: ['$verificationResendAttempts', -1] }, attempt] }
    },
    { $set: tokenFields, $unset: { verificationResendTokens: '' } }
  )

const findOneById = async (userId) => {
  try {
    const result = await GET_DB()
      .collection(USER_COLLECTION_NAME)
      .findOne({ _id: new ObjectId(userId) })
    return result
  } catch (error) {
    throw new Error(error, { cause: error })
  }
}

const findOneByEmail = async (emailValue) => {
  try {
    const result = await GET_DB()
      .collection(USER_COLLECTION_NAME)
      .findOne({ email: emailValue })
    return result
  } catch (error) {
    throw new Error(error, { cause: error })
  }
}

const update = async (userId, updateData) => {
  try {
    // Lọc từng field mà mình không cho phép cập nhật linh tinh
    Object.keys(updateData).forEach((fieldName) => {
      if (INVALID_UPDATE_FIELDS.includes(fieldName)) {
        delete updateData[fieldName]
      }
    })

    const result = await GET_DB()
      .collection(USER_COLLECTION_NAME)
      .findOneAndUpdate(
        { _id: new ObjectId(userId) },
        { $set: updateData },
        { returnDocument: 'after' } // trả về kết quả mới sau khi update
      )
    return result
  } catch (error) {
    throw new Error(error, { cause: error })
  }
}

export const userModel = {
  USER_COLLECTION_NAME,
  USER_COLLECTION_SCHEMA,
  USER_ROLES,
  PRIVATE_FIELDS_PROJECTION,
  ensureIndexes,
  createNew,
  activate,
  reserveVerificationResend,
  finishRegistrationEmail,
  replaceVerificationToken,
  findOneById,
  findOneByEmail,
  update
}
