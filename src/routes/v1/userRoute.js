import express from 'express'

import { userValidation } from '#src/validations/userValidation.js'
import { userController } from '#src/controllers/userController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'
import { multerUploadMiddleware } from '#src/middlewares/multerUploadMiddleware.js'

const Router = express.Router()

Router.route('/register').post(
  userValidation.createNew,
  userController.createNew
)

// Email verification disabled
// Router.route('/verify').put(userValidation.verifyAccount, userController.verifyAccount)

Router.route('/login').post(userValidation.login, userController.login)

Router.route('/logout').delete(userController.logout)

Router.route('/refresh_token').get(userController.refreshToken)

Router.route('/update').put(
  authMiddleware.isAuthorized,
  multerUploadMiddleware.upload.single('avatar'),
  userValidation.update,
  userController.update
)

export const userRoute = Router
