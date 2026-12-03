import { StatusCodes } from 'http-status-codes'

import ApiError from '#src/utils/ApiError.js'
import { WEBSITE_DOMAIN } from '#src/utils/constants.js'

export const corsOptions = {
  origin: function (origin, callback) {
    // Cho phép requests không có origin (mobile apps, curl, Postman, etc.)
    if (origin == null) {
      return callback(null, true)
    }

    // Bỏ dấu / cuối trước khi so sánh origin với domain frontend đã cấu hình
    const normalizedOrigin = origin.replace(/\/$/, '')
    if (normalizedOrigin && normalizedOrigin === WEBSITE_DOMAIN?.replace(/\/$/, '')) {
      return callback(null, true)
    }

    // Cuối cùng nếu domain không được chấp nhận thì trả về lỗi
    return callback(
      new ApiError(
        StatusCodes.FORBIDDEN,
        'Origin is not allowed.'
      )
    )
  },

  // Some legacy browsers (IE11, various SmartTVs) choke on 204
  optionsSuccessStatus: 200,
  exposedHeaders: ['Retry-After'],

  // CORS sẽ cho phép nhận cookies từ request
  credentials: true
}
