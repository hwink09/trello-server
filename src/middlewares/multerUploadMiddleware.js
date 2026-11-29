import { StatusCodes } from 'http-status-codes'
import multer from 'multer'

import ApiError from '#src/utils/ApiError.js'
import {
  LIMIT_COMMON_FILE_SIZE,
  ALLOW_COMMON_FILE_TYPES
} from '#src/utils/validators.js'

// Function kiểm tra loại nào được chấp nhận
const customFileFilter = (req, file, callback) => {
  // Đối với thằng multer kiểm tra kiểu file thì sử dụng mimetype
  if (!ALLOW_COMMON_FILE_TYPES.includes(file.mimetype)) {
    const errorMessage = 'File type is invalid. Only accept jpg, jpeg and png'
    return callback(
      new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage),
      null
    )
  }
  return callback(null, true)
}

const upload = multer({
  limits: { fileSize: LIMIT_COMMON_FILE_SIZE },
  fileFilter: customFileFilter
})

export const multerUploadMiddleware = {
  upload
}
