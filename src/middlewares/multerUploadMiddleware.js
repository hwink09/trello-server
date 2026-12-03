import { StatusCodes } from 'http-status-codes'
import multer from 'multer'

import ApiError from '#src/utils/ApiError.js'
import {
  LIMIT_COMMON_FILE_SIZE,
  ALLOW_COMMON_FILE_TYPES
} from '#src/utils/validators.js'

const unsupportedImage = 'File type is invalid. Only accept jpg, jpeg and png'
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex')
const pngHeader = Buffer.from('IHDR')
const pngImageData = Buffer.from('IDAT')
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex')

// Function kiểm tra loại nào được chấp nhận
const customFileFilter = (req, file, callback) => {
  // Đối với thằng multer kiểm tra kiểu file thì sử dụng mimetype
  if (!ALLOW_COMMON_FILE_TYPES.includes(file.mimetype)) {
    return callback(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, unsupportedImage))
  }
  return callback(null, true)
}

const isPng = (buffer) => {
  if (buffer.length < 45 || !buffer.subarray(0, 8).equals(pngSignature)
    || buffer.readUInt32BE(8) !== 13 || !buffer.subarray(12, 16).equals(pngHeader)
    || buffer.readUInt32BE(16) === 0 || buffer.readUInt32BE(20) === 0
    || !buffer.subarray(-12).equals(pngEnd)) {
    return false
  }
  const end = buffer.length - pngEnd.length
  let offset = 33
  let hasImageData = false
  while (offset + 12 <= end) {
    const length = buffer.readUInt32BE(offset)
    hasImageData ||= length > 0 && buffer.subarray(offset + 4, offset + 8).equals(pngImageData)
    offset += length + 12
  }
  return offset === end && hasImageData
}

// Check the buffered bytes before upload. Cloudinary enforces the detected image format.
const matchesImage = ({ buffer, mimetype }) => {
  if (mimetype === 'image/png') {
    return isPng(buffer)
  }
  return buffer.length >= 6
    && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    && buffer.readUInt16BE(buffer.length - 2) === 0xffd9
}

const singleImage = (fieldName, fields = 0) => {
  const parse = multer({
    limits: {
      fileSize: LIMIT_COMMON_FILE_SIZE + 1,
      files: 1,
      fields,
      fieldSize: 2 * 1024,
      parts: fields + 2
    },
    fileFilter: customFileFilter
  }).single(fieldName)

  return (req, res, next) => parse(req, res, error => {
    if (error?.code === 'LIMIT_FILE_SIZE' || req.file?.size > LIMIT_COMMON_FILE_SIZE) {
      return next(new ApiError(StatusCodes.REQUEST_TOO_LONG, 'Maximum file size exceeded (10 MiB).'))
    }
    if (error instanceof ApiError) {
      return next(error)
    }
    if (error) {
      return next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Invalid multipart upload.'))
    }
    if (req.file && !matchesImage(req.file)) {
      return next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, unsupportedImage))
    }
    next()
  })
}

export const multerUploadMiddleware = {
  singleImage
}
