import Joi from 'joi'
import { ObjectId } from 'mongodb'

import { GET_DB } from '#src/config/mongodb.js'
import { OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE } from '#src/utils/validators.js'

// Define Collection (name & schema)
const COLUMN_COLLECTION_NAME = 'columns'
const COLUMN_COLLECTION_SCHEMA = Joi.object({
  boardId: Joi.string()
    .required()
    .pattern(OBJECT_ID_RULE)
    .message(OBJECT_ID_RULE_MESSAGE),
  title: Joi.string().required().min(3).max(50).trim().strict(),

  // Lưu ý các item trong mảng cardOrderIds là ObjectId nên cần thêm pattern cho chuẩn nhé
  cardOrderIds: Joi.array()
    .items(Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE))
    .default([]),

  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})

const INVALID_UPDATE_FIELDS = ['_id', 'boardId', 'createdAt']

const validateBeforeCreate = async (data) => {
  return await COLUMN_COLLECTION_SCHEMA.validateAsync(data, {
    abortEarly: false
  })
}

const createNew = async (data, session) => {
  const validData = await validateBeforeCreate(data)
  const newColumnToAdd = {
    ...validData,
    boardId: new ObjectId(validData.boardId)
  }

  return await GET_DB()
    .collection(COLUMN_COLLECTION_NAME)
    .insertOne(newColumnToAdd, { session })
}

const findOneById = async (columnId, session) => {
  return await GET_DB()
    .collection(COLUMN_COLLECTION_NAME)
    .findOne({
      _id: new ObjectId(columnId), _destroy: false
    }, { session })
}

// Push một cái giá trị cardId vào cuối mảng cardOrderIds
const pushCardOrderIds = async (card, session) => {
  const result = await GET_DB()
    .collection(COLUMN_COLLECTION_NAME)
    .findOneAndUpdate(
      { _id: new ObjectId(card.columnId) },
      { $push: { cardOrderIds: new ObjectId(card._id) } },
      { returnDocument: 'after', session }
    )

  return result
}

const update = async (columnId, updateData, session) => {
  // Lọc những cái field mà chúng ta không cho phép cập nhật linh tinh
  Object.keys(updateData).forEach((fieldName) => {
    if (INVALID_UPDATE_FIELDS.includes(fieldName)) {
      delete updateData[fieldName]
    }
  })

  // Đối với những dữ liệu liên quan đến ObjectId, biến đổi ở đây
  if (updateData.cardOrderIds) {
    updateData.cardOrderIds = updateData.cardOrderIds.map(
      (_id) => new ObjectId(_id)
    )
  }

  const result = await GET_DB()
    .collection(COLUMN_COLLECTION_NAME)
    .findOneAndUpdate(
      { _id: new ObjectId(columnId) },
      { $set: updateData },
      { returnDocument: 'after', session }
    )

  return result
}

const deleteOneById = async (columnId, session) => {
  return await GET_DB()
    .collection(COLUMN_COLLECTION_NAME)
    .deleteOne({
      _id: new ObjectId(columnId)
    }, { session })
}

const findIdsByBoard = (boardId, session) => GET_DB()
  .collection(COLUMN_COLLECTION_NAME)
  .find({ boardId: new ObjectId(boardId), _destroy: false }, { session, projection: { _id: 1 } })
  .map(({ _id }) => _id.toString())
  .toArray()

const pullCardOrderId = (columnId, cardId, session) => GET_DB()
  .collection(COLUMN_COLLECTION_NAME)
  .updateOne({ _id: new ObjectId(columnId) }, { $pull: { cardOrderIds: new ObjectId(cardId) } }, { session })

export const columnModel = {
  findIdsByBoard,
  pullCardOrderId,
  COLUMN_COLLECTION_NAME,
  COLUMN_COLLECTION_SCHEMA,
  createNew,
  findOneById,
  pushCardOrderIds,
  update,
  deleteOneById
}
