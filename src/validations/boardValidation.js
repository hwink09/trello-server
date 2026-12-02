import { StatusCodes } from 'http-status-codes'
import Joi from 'joi'

import ApiError from '#src/utils/ApiError.js'
import { BOARD_TYPES, DEFAULT_ITEMS_PER_PAGE, DEFAULT_PAGE } from '#src/utils/constants.js'
import { OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE } from '#src/utils/validators.js'

// Kiểm tra và chuẩn hóa query tìm kiếm, phân trang board
const getBoards = (req, res, next) => {
  const { page, itemsPerPage, q: queryFilter } = req.query
  const requestedPage = page || DEFAULT_PAGE
  const requestedItems = itemsPerPage || DEFAULT_ITEMS_PER_PAGE
  if (
    ![requestedPage, requestedItems].every((value) => /^\d+$/.test(String(value)) && Number(value) >= 1) ||
    Number(requestedPage) > 1_000_000 || Number(requestedItems) > 100 ||
    (queryFilter !== undefined && (typeof queryFilter?.title !== 'string' || queryFilter.title.length > 100))
  ) {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Invalid board search or pagination.')
  }

  res.locals.boardSearch = {
    page: parseInt(requestedPage, 10),
    itemsPerPage: parseInt(requestedItems, 10),
    queryFilter
  }
  next()
}

const createNew = async (req, res, next) => {
  /**
   * Note: Mặc định không cần phải custom message ở phía BE vì để cho FE tự validate và custom phía FE cho đẹp
   * BE chỉ cần validate ĐẢM BẢO DỮ LIỆU CHUẨN XÁC và trả về message mặc định từ thư viện là được
   * Quan trọng: Việc validate dữ liệu là BẮT BUỘC phải có ở phía BE vì đây là điểm cuối để lưu trữ dữ liệu vào database
   * Và thông thường trong thực tế, điều tốt nhất cho hệ thống là hãy luôn validate dữ liệu ở cả BE và FE
   */
  const correctCondition = Joi.object({
    title: Joi.string().required().min(3).max(50).trim().strict().message({
      'any.required': 'Title is required',
      'string.empty': 'Title is not allowed to be empty',
      'string.min': 'Title length must be at least 3 characters long',
      'string.max': 'Title length must be less than or equal to 50 chars long',
      'string.trim': 'Title must not have leading or trailing whitespce'
    }),
    description: Joi.string().required().min(3).max(255).trim().strict(),
    type: Joi.string()
      .valid(BOARD_TYPES.PUBLIC, BOARD_TYPES.PRIVATE)
      .required()
  })

  try {
    // abortEarly: false để trường hợp có nhiều lỗi validation thì trả về tất cả
    await correctCondition.validateAsync(req.body, { abortEarly: false })
    next()
  } catch (error) {
    next(
      new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message)
    )
  }
}

const update = async (req, res, next) => {
  // Lưu ý không dùng required khi update
  const correctCondition = Joi.object({
    title: Joi.string().min(3).max(50).trim().strict(),
    description: Joi.string().min(3).max(255).trim().strict(),
    type: Joi.string().valid(BOARD_TYPES.PUBLIC, BOARD_TYPES.PRIVATE),
    columnOrderIds: Joi.array().items(
      Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE)
    )
  })

  try {
    // abortEarly: false để trường hợp có nhiều lỗi validation thì trả về tất cả
    req.body = await correctCondition.min(1).validateAsync(req.body, { abortEarly: false })
    next()
  } catch (error) {
    next(
      new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message)
    )
  }
}

const moveCardToDifferentColumn = async (req, res, next) => {
  const correctCondition = Joi.object({
    currentCardId: Joi.string()
      .required()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),

    prevColumnId: Joi.string()
      .required()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),
    prevCardOrderIds: Joi.array()
      .required()
      .items(
        Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE)
      ),

    nextColumnId: Joi.string()
      .required()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),
    nextCardOrderIds: Joi.array()
      .required()
      .items(
        Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE)
      )
  })

  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false
    })
    next()
  } catch (error) {
    next(
      new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message)
    )
  }
}

export const boardValidation = {
  getBoards,
  createNew,
  update,
  moveCardToDifferentColumn
}
