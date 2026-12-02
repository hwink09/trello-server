import Joi from 'joi'
import { ObjectId } from 'mongodb'

import { GET_DB } from '#src/config/mongodb.js'
import { cardModel } from '#src/models/cardModel.js'
import { columnModel } from '#src/models/columnModel.js'
import { userModel } from '#src/models/userModel.js'
import { BOARD_TYPES } from '#src/utils/constants.js'
import { OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE } from '#src/utils/validators.js'

// Define Collection (Name & Schema)
const BOARD_COLLECTION_NAME = 'boards'
const BOARD_COLLECTION_SCHEMA = Joi.object({
  title: Joi.string().required().min(3).max(50).trim().strict(),
  slug: Joi.string().required().min(3).trim().strict(),
  description: Joi.string().required().min(3).max(255).trim().strict(),
  type: Joi.string()
    .valid(...Object.values(BOARD_TYPES))
    .required(),

  columnOrderIds: Joi.array()
    .items(Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE))
    .default([]),

  // Những Admin của board
  ownerIds: Joi.array()
    .items(Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE))
    .default([]),

  // Những thành viên (member) của board
  memberIds: Joi.array()
    .items(Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE))
    .default([]),

  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})

const INVALID_UPDATE_FIELDS = ['_id', 'createdAt']

const validateBeforeCreate = async (data) => {
  return await BOARD_COLLECTION_SCHEMA.validateAsync(data, {
    abortEarly: false
  })
}

const createNew = async (userId, data) => {
  const validData = await validateBeforeCreate(data)
  const newBoardToAdd = {
    ...validData,
    ownerIds: [new ObjectId(userId)]
  }
  return await GET_DB().collection(BOARD_COLLECTION_NAME).insertOne(newBoardToAdd)
}

const findOneById = async (boardId, session) => {
  return await GET_DB()
    .collection(BOARD_COLLECTION_NAME)
    .findOne({
      _id: new ObjectId(boardId), _destroy: false
    }, { session })
}

const getBoards = async (userId, page, itemsPerPage, queryFilter) => {
  const queryConditions = [
    // Điều kiện 01: Board không bị xóa
    { _destroy: false },
    // Điều kiện 02: Người thực hiện request phải là thành viên của board đó (ownerIds hoặc memberIds), sử dụng $all của mongodb
    {
      $or: [
        {
          ownerIds: { $all: [new ObjectId(userId)] }
        },
        {
          memberIds: { $all: [new ObjectId(userId)] }
        }
      ]
    }
  ]

  // Search the title as literal text, including punctuation.
  if (queryFilter?.title) {
    const title = queryFilter.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    queryConditions.push({ title: { $regex: title, $options: 'i' } })
  }

  const query = await GET_DB()
    .collection(BOARD_COLLECTION_NAME)
    .aggregate(
      [
        { $match: { $and: queryConditions } },
        // Sort title của board theo A-Z (mặc định sẽ bị chữ B hoa đứng trước a thường theo chuẫn ASCII)
        { $sort: { title: 1 } },
        // $facet để xử lí nhiều luồng trong một query
        {
          $facet: {
            // 1. Query boards
            queryBoards: [
              { $skip: (page - 1) * itemsPerPage }, // Bỏ qua số lượng bản ghi của những trang trước đó
              { $limit: itemsPerPage } // Giới hạn tối đa số lượng bản ghi trả về trong một page
            ],
            // 2. Query đến tổng tất cả số lượng bản ghi board trong DB và trả về vào biến countedAllBoards
            queryTotalBoard: [{ $count: 'countedAllBoards' }]
          }
        }
      ],
      // Khai báo thêm thuộc tính collation locale 'en' để fix B hoa và a thường ở trên
      { collation: { locale: 'en' } }
    )
    .toArray()

  const res = query[0]
  return {
    boards: res.queryBoards || [],
    totalBoards: res.queryTotalBoard[0]?.countedAllBoards || 0
  }
}

// Query tổng hợp (aggregate) để lấy toàn bộ columns và cards thuộc về board
const getDetails = async (userId, boardId) => {
  // giống với findOneById - sẽ update aggregate
  const queryConditions = [
    { _id: new ObjectId(boardId) },
    { _destroy: false },
    {
      $or: [
        {
          ownerIds: { $all: [new ObjectId(userId)] }
        },
        {
          memberIds: { $all: [new ObjectId(userId)] }
        }
      ]
    }
  ]

  const result = await GET_DB()
    .collection(BOARD_COLLECTION_NAME)
    .aggregate([
      { $match: { $and: queryConditions } },
      {
        $lookup: {
          from: columnModel.COLUMN_COLLECTION_NAME,
          localField: '_id',
          foreignField: 'boardId',
          as: 'columns',
          pipeline: [{ $match: { _destroy: false } }]
        }
      },
      {
        $lookup: {
          from: cardModel.CARD_COLLECTION_NAME,
          localField: '_id',
          foreignField: 'boardId',
          as: 'cards',
          pipeline: [{ $match: { _destroy: false } }]
        }
      },
      {
        $lookup: {
          from: userModel.USER_COLLECTION_NAME,
          localField: 'ownerIds',
          foreignField: '_id',
          as: 'owners',
          // pipeline trong lookup là để xử lí một hoặc nhiều luồng cần thiết
          // $project: để lọc những trường cần thiết bằng cách gán giá trị bằng 0
          pipeline: [{ $project: userModel.PRIVATE_FIELDS_PROJECTION }]
        }
      },
      {
        $lookup: {
          from: userModel.USER_COLLECTION_NAME,
          localField: 'memberIds',
          foreignField: '_id',
          as: 'members',
          pipeline: [{ $project: userModel.PRIVATE_FIELDS_PROJECTION }]
        }
      }
    ])
    .toArray()
  return result[0] || null
}

// Push một cái giá trị columnId vào cuối mảng columnOrderIds
// Dùng $push trong mongodb ở trường hợp này để đây một phần tử vào cuối mảng
const pushColumnOrderIds = async (column, session) => {
  const result = await GET_DB()
    .collection(BOARD_COLLECTION_NAME)
    .findOneAndUpdate(
      { _id: new ObjectId(column.boardId) },
      { $push: { columnOrderIds: new ObjectId(column._id) } },
      { returnDocument: 'after', session }
    )

  return result
}

// Lấy một phần tử columnId ra khỏi mảng columnOrderIds
// Dùng $pull trong mongodb ở trường hợp này để lấy một phần tử ra khỏi mảng rồi xóa nó đi
const pullColumnOrderIds = async (column, session) => {
  const result = await GET_DB()
    .collection(BOARD_COLLECTION_NAME)
    .findOneAndUpdate(
      { _id: new ObjectId(column.boardId) },
      { $pull: { columnOrderIds: new ObjectId(column._id) } },
      { returnDocument: 'after', session }
    )

  return result
}

const update = async (boardId, updateData, session) => {
  // Lọc những cái field mà chúng ta không cho phép cập nhật linh tinh
  Object.keys(updateData).forEach((fieldName) => {
    if (INVALID_UPDATE_FIELDS.includes(fieldName)) {
      delete updateData[fieldName]
    }
  })

  // Đối với những dữ liệu liên quan đến ObjectId, biến đổi ở đây
  if (updateData.columnOrderIds) {
    updateData.columnOrderIds = updateData.columnOrderIds.map(
      (_id) => new ObjectId(_id)
    )
  }

  const result = await GET_DB()
    .collection(BOARD_COLLECTION_NAME)
    .findOneAndUpdate(
      { _id: new ObjectId(boardId) },
      { $set: updateData },
      { returnDocument: 'after', session }
    )

  return result
}

const pushMembersIds = async (boardId, userId, session) => {
  const result = await GET_DB()
    .collection(BOARD_COLLECTION_NAME)
    .findOneAndUpdate(
      { _id: new ObjectId(boardId), _destroy: false },
      { $addToSet: { memberIds: new ObjectId(userId) } },
      { returnDocument: 'after', session }
    )

  return result
}

export const boardModel = {
  BOARD_COLLECTION_NAME,
  BOARD_COLLECTION_SCHEMA,
  createNew,
  findOneById,
  getBoards,
  getDetails,
  pushColumnOrderIds,
  update,
  pullColumnOrderIds,
  pushMembersIds
}
