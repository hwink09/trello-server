/* eslint-disable no-console */
import { once } from 'node:events'
import { createServer } from 'node:http'

import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { Server } from 'socket.io'

import { corsOptions } from '#src/config/cors.js'
import { env } from '#src/config/environment.js'
import { CLOSE_DB, CONNECT_DB } from '#src/config/mongodb.js'
import { errorHandlingMiddleware } from '#src/middlewares/errorHandlingMiddleware.js'
import { invitationModel } from '#src/models/invitationModel.js'
import { userModel } from '#src/models/userModel.js'
import { APIs_V1 } from '#src/routes/v1/index.js'
import { authenticateInvitationSockets } from '#src/sockets/inviteUserToBoardSocket.js'

const START_SERVER = async () => {
  const app = express()
  // Hỗ trợ query lồng nhau như q[title] khi tìm board.
  app.set('query parser', 'extended')

  // Tắt cache cho các phản hồi API.
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  app.use(cookieParser())
  app.use(cors(corsOptions))
  app.use(express.json())
  app.use((req, res, next) => {
    req.body ??= {}
    next()
  })

  app.use('/v1', APIs_V1)
  app.use(errorHandlingMiddleware)

  // Dùng chung HTTP server cho Express và Socket.IO.
  const server = createServer(app)
  const io = new Server(server, {
    cors: corsOptions,
    // Kiểm tra Origin cho cả kết nối WebSocket.
    allowRequest: (req, callback) =>
      corsOptions.origin(req.headers.origin, (error, allowed) => {
        callback(null, !error && allowed)
      }),
    transports: ['polling', 'websocket'],
    // Tăng thời gian chờ khi Render tạm ngưng dịch vụ.
    pingTimeout: 60000,
    pingInterval: 25000
  })

  authenticateInvitationSockets(io)
  app.locals.io = io

  const listening = once(server, 'listening')
  if (env.BUILD_MODE === 'production') {
    server.listen(env.PORT, () => {
      console.log(
        `3. Production: Hello ${env.AUTHOR}, Back-end Server is running successfully at Port: ${env.PORT}`
      )
    })
  } else {
    server.listen(env.LOCAL_DEV_APP_PORT, env.LOCAL_DEV_APP_HOST, () => {
      console.log(
        `3. Local DEV: Hello ${env.AUTHOR}, Back-end Server is running successfully at Host ${env.LOCAL_DEV_APP_HOST} and Port: ${env.LOCAL_DEV_APP_PORT}`
      )
    })
  }

  await listening
  let shuttingDown = false

  // Đóng Socket.IO và HTTP trước khi ngắt kết nối MongoDB.
  const shutdown = async (exitCode) => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    process.exitCode = exitCode
    console.log('4. Server is shutting down...')

    // Giữ tiến trình hoạt động cho đến khi dọn dẹp xong hoặc hết hạn.
    const timeout = setTimeout(() => {
      console.error('Server shutdown timed out.')
      process.exit(1)
    }, 10_000)

    try {
      try {
        // Socket.IO cũng đóng HTTP server và chờ các request đang xử lý.
        await io.close()
      } finally {
        await CLOSE_DB()
        console.log('5. Disconnected from MongoDB.')
      }
    } finally {
      clearTimeout(timeout)
    }
  }

  const signals = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143, SIGBREAK: 149 }
  for (const [signal, exitCode] of Object.entries(signals)) {
    process.on(signal, () => {
      shutdown(exitCode).catch((error) => {
        console.error('Error shutting down the server:', error.name)
        process.exitCode = 1
      })
    })
  }
}

// Kết nối MongoDB và chuẩn bị index trước khi nhận request.
try {
  console.log('1. Connecting to MongoDB Atlas...')
  await CONNECT_DB()
  console.log('2. Connected to MongoDB Atlas!')
  await userModel.ensureIndexes().catch((error) => {
    if (error.code === 11000) {
      console.error(
        'Cannot enforce unique user emails. Resolve duplicate user records before starting the server.'
      )
    }
    throw error
  })
  await invitationModel.ensureIndexes().catch((error) => {
    if (error.code === 'PENDING_INVITATION_DUPLICATES' || error.code === 11000) {
      console.error('Cannot enforce unique pending invitations. Resolve duplicate records before starting the server.')
    }
    throw error
  })
  await START_SERVER()
} catch (error) {
  console.error('Error starting the server:', error.name)
  process.exitCode = 1
  await CLOSE_DB()
}
