import express from 'express'

import { cardController } from '#src/controllers/cardController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'
import { multerUploadMiddleware } from '#src/middlewares/multerUploadMiddleware.js'
import { validateObjectId } from '#src/utils/validators.js'
import { cardValidation } from '#src/validations/cardValidation.js'

const Router = express.Router()

Router.use(authMiddleware.isAuthorized)
Router.param('id', validateObjectId)

// Tạo card trong column
Router.post('/', cardValidation.createNew, cardController.createNew)

// Cập nhật card
Router.put(
  '/:id',
  cardController.authorizeCoverUpload,
  multerUploadMiddleware.singleImage('cardCover'),
  cardValidation.update,
  cardController.update
)

// Xóa card
Router.delete('/:id', cardController.deleteItem)

export const cardRoute = Router
