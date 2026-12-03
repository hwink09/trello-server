import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { StatusCodes } from 'http-status-codes'

import { userController } from '#src/controllers/userController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'
import { multerUploadMiddleware } from '#src/middlewares/multerUploadMiddleware.js'
import { userValidation } from '#src/validations/userValidation.js'

const Router = express.Router()

const accountRateLimitOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    statusCode: StatusCodes.TOO_MANY_REQUESTS,
    message: 'Too many requests. Please try again later.'
  }
}
const loginRateLimiter = rateLimit({ ...accountRateLimitOptions, limit: 30 })
const registrationRateLimiter = rateLimit({ ...accountRateLimitOptions, limit: 10 })
const verificationRateLimiter = rateLimit({ ...accountRateLimitOptions, limit: 30 })

// Đăng ký tài khoản
Router.post('/register', registrationRateLimiter, userValidation.createNew, userController.createNew)

// Gửi lại email xác minh nếu tài khoản chưa được xác minh
Router.post(
  '/resend-verification',
  verificationRateLimiter,
  userValidation.resendVerificationEmail,
  userController.resendVerificationEmail
)

// Xác minh email đăng ký
Router.put('/verify', userValidation.verifyAccount, userController.verifyAccount)

// Đăng nhập
Router.post('/login', loginRateLimiter, userValidation.login, userController.login)

// Đăng xuất
Router.delete('/logout', userController.logout)

// Làm mới access token
Router.get('/refresh_token', userController.refreshToken)

// Lấy thông tin phiên hiện tại
Router.get('/me', authMiddleware.isAuthorized, userController.getSession)

// Cập nhật hồ sơ, ảnh đại diện hoặc mật khẩu
Router.put(
  '/update',
  authMiddleware.isAuthorized,
  multerUploadMiddleware.singleImage('avatar', 3),
  userValidation.update,
  userController.update
)

export const userRoute = Router
