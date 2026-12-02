import express from 'express'
import { StatusCodes } from 'http-status-codes'

import { boardRoute } from '#src/routes/v1/boardRoute.js'
import { cardRoute } from '#src/routes/v1/cardRoute.js'
import { columnRoute } from '#src/routes/v1/columnRoute.js'
import { invitationRoute } from '#src/routes/v1/invitationRoute.js'
import { userRoute } from '#src/routes/v1/userRoute.js'

const Router = express.Router()

// Kiểm tra trạng thái API v1
Router.get('/status', (req, res) => {
  res.status(StatusCodes.OK).json({ message: 'APIs V1 are ready to use.' })
})

// Quản lý board
Router.use('/boards', boardRoute)

// Quản lý column
Router.use('/columns', columnRoute)

// Quản lý card
Router.use('/cards', cardRoute)

// Quản lý tài khoản và phiên đăng nhập
Router.use('/users', userRoute)

// Quản lý lời mời vào board
Router.use('/invitations', invitationRoute)

export const APIs_V1 = Router
