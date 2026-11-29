import Joi from 'joi'
import { ObjectId } from 'mongodb'

import { GET_DB } from '#src/config/mongodb.js'
import { USER_ROLES } from '#src/utils/constants.js'
import { EMAIL_RULE, EMAIL_RULE_MESSAGE } from '#src/utils/validators.js'

// Define Collection (name & schema)
const USER_COLLECTION_NAME = 'users'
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

  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})

// Chỉ định ra những Fields mà chúng ta không muốn cho phép cập nhật trong hàm update()
const INVALID_UPDATE_FIELDS = ['_id', 'email', 'username', 'createdAt', 'isActive', 'verifyToken']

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

const deleteUnverified = (userId, verifyToken) => GET_DB()
  .collection(USER_COLLECTION_NAME)
  .deleteOne({ _id: userId, isActive: false, verifyToken })

const activate = (email, verifyToken) => GET_DB()
  .collection(USER_COLLECTION_NAME)
  .findOneAndUpdate(
    { email, isActive: { $ne: true }, verifyToken },
    { $set: { isActive: true, verifyToken: null } },
    { returnDocument: 'after' }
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
  ensureIndexes,
  createNew,
  deleteUnverified,
  activate,
  findOneById,
  findOneByEmail,
  update
}
