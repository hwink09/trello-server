import Joi from 'joi'
import { StatusCodes } from 'http-status-codes'
import { ObjectId } from 'mongodb'

import { GET_DB } from '#src/config/mongodb.js'
import { boardModel } from '#src/models/boardModel.js'
import { userModel } from '#src/models/userModel.js'
import ApiError from '#src/utils/ApiError.js'
import { BOARD_INVITATION_STATUS, INVITATION_TYPES } from '#src/utils/constants.js'
import { OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE } from '#src/utils/validators.js'

// Define collection (name and schema)
const INVITATION_COLLECTION_NAME = 'invitations'
const INVITATION_COLLECTION_SCHEMA = Joi.object({
  inviterId: Joi.string()
    .required()
    .pattern(OBJECT_ID_RULE)
    .message(OBJECT_ID_RULE_MESSAGE), // người đi mời
  inviteeId: Joi.string()
    .required()
    .pattern(OBJECT_ID_RULE)
    .message(OBJECT_ID_RULE_MESSAGE), // người được mời

  type: Joi.string()
    .required()
    .valid(...Object.values(INVITATION_TYPES)),

  // Lời mời là board thì sẽ lưu thêm dữ liệu boardInvitation - optional
  boardInvitation: Joi.object({
    boardId: Joi.string()
      .required()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),
    status: Joi.string()
      .required()
      .valid(...Object.values(BOARD_INVITATION_STATUS))
  }).optional(),

  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})

// Chỉ định ra những field mà không muốn cho phép cập nhật trong hàm update
const INVALID_UPDATE_FIELDS = ['_id', 'inviteeId', 'inviterId', 'type', 'createdAt']
const pendingBoardInvitation = {
  type: INVITATION_TYPES.BOARD_INVITATION,
  'boardInvitation.status': BOARD_INVITATION_STATUS.PENDING,
  _destroy: false
}
const pendingInvitationKey = { inviteeId: 1, 'boardInvitation.boardId': 1 }

const ensureIndexes = async () => {
  const collection = GET_DB().collection(INVITATION_COLLECTION_NAME)
  // Inventory legacy duplicates without rewriting or deleting invitation history.
  const duplicates = await collection.aggregate([
    { $match: pendingBoardInvitation },
    { $group: { _id: { inviteeId: '$inviteeId', boardId: '$boardInvitation.boardId' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 }
  ]).toArray()
  if (duplicates.length) {
    throw new ApiError(StatusCodes.CONFLICT, 'Duplicate pending board invitations exist.', {
      code: 'PENDING_INVITATION_DUPLICATES'
    })
  }
  return collection.createIndex(pendingInvitationKey, {
    name: 'unique_pending_board_invitation',
    unique: true,
    partialFilterExpression: pendingBoardInvitation
  })
}

const validateBeforeCreate = async (data) => {
  return await INVITATION_COLLECTION_SCHEMA.validateAsync(data, {
    abortEarly: false
  })
}

const createNewBoardInvitation = async (data) => {
  const validData = await validateBeforeCreate(data)
  // Biến đổi một số dữ liệu liên quan tới ObjectId chuẩn chỉnh
  const newInvitationToAdd = {
    ...validData,
    inviterId: new ObjectId(validData.inviterId),
    inviteeId: new ObjectId(validData.inviteeId),
    boardInvitation: {
      ...validData.boardInvitation,
      boardId: new ObjectId(validData.boardInvitation.boardId)
    }
  }
  const collection = GET_DB().collection(INVITATION_COLLECTION_NAME)
  const filter = {
    ...pendingBoardInvitation,
    inviteeId: newInvitationToAdd.inviteeId,
    'boardInvitation.boardId': newInvitationToAdd.boardInvitation.boardId
  }

  try {
    const result = await collection.findOneAndUpdate(
      filter,
      { $setOnInsert: newInvitationToAdd },
      { upsert: true, returnDocument: 'after', includeResultMetadata: true }
    )
    return { invitation: result.value, created: !result.lastErrorObject.updatedExisting }
  } catch (error) {
    if (error.code !== 11000) {
      throw error
    }
    // The partial unique index can select a winner when two upserts race.
    const invitation = await collection.findOne(filter)
    if (!invitation) {
      throw new ApiError(StatusCodes.CONFLICT, 'The invitation has changed. Please try again.')
    }
    return { invitation, created: false }
  }
}

const findOneById = async (invitationId, session) => {
  const result = await GET_DB()
    .collection(INVITATION_COLLECTION_NAME)
    .findOne({ _id: new ObjectId(invitationId), _destroy: false }, { session })
  return result
}

const update = async (invitationId, updateData, session) => {
  // Loại bỏ những field không được phép cập nhật
  Object.keys(updateData).forEach((fieldName) => {
    if (INVALID_UPDATE_FIELDS.includes(fieldName)) {
      delete updateData[fieldName]
    }
  })

  // Đối với những dữ liệu liên quan đến ObjectId thì chuyển đổi lại
  if (updateData.boardInvitation) {
    updateData.boardInvitation = {
      ...updateData.boardInvitation,
      boardId: new ObjectId(updateData.boardInvitation.boardId)
    }
  }

  const result = await GET_DB()
    .collection(INVITATION_COLLECTION_NAME)
    .findOneAndUpdate(
      { _id: new ObjectId(invitationId) },
      { $set: updateData },
      { returnDocument: 'after', session }
    )
  return result
}
// Tìm tất cả lời mời dành cho một user
const findByUser = async (userId) => {
  const queryConditions = [
    { inviteeId: new ObjectId(userId) },
    { _destroy: false }
  ]

  const results = await GET_DB()
    .collection(INVITATION_COLLECTION_NAME)
    .aggregate([
      { $match: { $and: queryConditions } },
      {
        $lookup: {
          from: userModel.USER_COLLECTION_NAME,
          localField: 'inviterId', // Người đi mời
          foreignField: '_id',
          as: 'inviter',
          pipeline: [{ $project: userModel.PRIVATE_FIELDS_PROJECTION }]
        }
      },
      {
        $lookup: {
          from: userModel.USER_COLLECTION_NAME,
          localField: 'inviteeId', // Người được mời
          foreignField: '_id',
          as: 'invitee',
          pipeline: [{ $project: userModel.PRIVATE_FIELDS_PROJECTION }]
        }
      },
      {
        $lookup: {
          from: boardModel.BOARD_COLLECTION_NAME,
          localField: 'boardInvitation.boardId', // Thông tin của board
          foreignField: '_id',
          as: 'board',
          pipeline: [{ $project: { title: 1 } }]
        }
      }
    ])
    .toArray()

  return results
}

export const invitationModel = {
  INVITATION_COLLECTION_NAME,
  INVITATION_COLLECTION_SCHEMA,
  ensureIndexes,
  createNewBoardInvitation,
  findOneById,
  update,
  findByUser
}
