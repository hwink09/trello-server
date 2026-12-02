import express from 'express'

import { userController } from '#src/controllers/userController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'
import { multerUploadMiddleware } from '#src/middlewares/multerUploadMiddleware.js'
import { userValidation } from '#src/validations/userValidation.js'

const Router = express.Router()

// Đăng ký tài khoản
Router.post('/register', userValidation.createNew, userController.createNew)

// Xác minh email đăng ký
Router.put('/verify', userValidation.verifyAccount, userController.verifyAccount)

// Đăng nhập
Router.post('/login', userValidation.login, userController.login)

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
  multerUploadMiddleware.upload.single('avatar'),
  userValidation.update,
  userController.update
)

export const userRoute = Router
