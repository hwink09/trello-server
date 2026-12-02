/* eslint-disable no-unused-vars */
import { StatusCodes } from 'http-status-codes'

export const errorHandlingMiddleware = (err, req, res, next) => {
  const statusCode = err.statusCode || StatusCodes.INTERNAL_SERVER_ERROR
  const message = statusCode === StatusCodes.INTERNAL_SERVER_ERROR
    ? 'Something went wrong. Please try again.'
    : err.message
  res.status(statusCode).json({ statusCode, message })
}
