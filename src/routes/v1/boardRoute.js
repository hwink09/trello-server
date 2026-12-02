import express from 'express'

import { boardController } from '#src/controllers/boardController.js'
import { authMiddleware } from '#src/middlewares/authMiddleware.js'
import { validateObjectId } from '#src/utils/validators.js'
import { boardValidation } from '#src/validations/boardValidation.js'

const Router = express.Router()

Router.use(authMiddleware.isAuthorized)
Router.param('id', validateObjectId)

// Lấy danh sách board của người dùng
Router.get('/', boardValidation.getBoards, boardController.getBoards)

// Tạo board mới
Router.post('/', boardValidation.createNew, boardController.createNew)

// Di chuyển card giữa các column trong cùng board
Router.put(
  '/supports/moving_card',
  boardValidation.moveCardToDifferentColumn,
  boardController.moveCardToDifferentColumn
)

// Lấy chi tiết board
Router.get('/:id', boardController.getDetails)

// Cập nhật thông tin board
Router.put('/:id', boardValidation.update, boardController.update)

export const boardRoute = Router
