/* eslint-disable no-unused-vars */
import { StatusCodes } from 'http-status-codes'
import ApiError from '#src/utils/ApiError.js'

export const errorHandlingMiddleware = (err, req, res, next) => {
  const statusCode = err.statusCode || StatusCodes.INTERNAL_SERVER_ERROR
  const message = statusCode === StatusCodes.INTERNAL_SERVER_ERROR
    ? 'Something went wrong. Please try again.'
    : err.message
  const body = { statusCode, message }
  if (statusCode < 500 && err instanceof ApiError && err.code) {
    body.code = err.code
  }
  res.status(statusCode).json(body)
}
