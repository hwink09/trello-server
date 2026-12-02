import express from 'express'

import { columnController } from '#src/controllers/columnController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'
import { validateObjectId } from '#src/utils/validators.js'
import { columnValidation } from '#src/validations/columnValidation.js'

const Router = express.Router()

Router.use(authMiddleware.isAuthorized)
Router.param('id', validateObjectId)

// Tạo column trong board
Router.post('/', columnValidation.createNew, columnController.createNew)

// Cập nhật column
Router.put('/:id', columnValidation.update, columnController.update)

// Xóa column và các card bên trong
Router.delete('/:id', columnController.deleteItem)

export const columnRoute = Router
