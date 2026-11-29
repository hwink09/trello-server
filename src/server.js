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
import { userModel } from '#src/models/userModel.js'
import { APIs_V1 } from '#src/routes/v1/index.js'
import { inviteUserToBoardSocket } from '#src/sockets/inviteUserToBoardSocket.js'
import { WHITELIST_DOMAINS } from '#src/utils/constants.js'

const START_SERVER = async () => {
  const app = express()
  // Preserve nested query parameters such as q[title] for board search.
  app.set('query parser', 'extended')
  // Fix cache from disk của Express
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  // Cấu hình cookie-parser
  app.use(cookieParser())

  // Xử lí CORS
  app.use(cors(corsOptions))

  // Enable req.body json data
  app.use(express.json())
  app.use((req, res, next) => {
    req.body ??= {}
    next()
  })

  // use API V1
  app.use('/v1', APIs_V1)

  // Middleware xử lí lỗi tập trung
  app.use(errorHandlingMiddleware)

  // Tạo HTTP server từ Express app để tích hợp với Socket.io
  const server = createServer(app)

  // Khởi tạo biến io với server và cors configuration cho Socket.IO
  const io = new Server(server, {
    cors: {
      origin: function (origin, callback) {
        // Cho phép dev environment
        if (env.BUILD_MODE === 'dev') {
          return callback(null, true)
        }

        // Cho phép requests không có origin (mobile apps, server-to-server)
        if (!origin) {
          return callback(null, true)
        }

        // Normalize và kiểm tra whitelist
        const normalizedOrigin = origin.endsWith('/') ? origin.slice(0, -1) : origin
        const isAllowed = WHITELIST_DOMAINS.some((domain) => {
          const normalizedDomain = domain.endsWith('/')
            ? domain.slice(0, -1)
            : domain
          return normalizedDomain === normalizedOrigin
        })

        if (isAllowed) {
          return callback(null, true)
        }

        callback(new Error('Not allowed by CORS'))
      },
      credentials: true,
      methods: ['GET', 'POST']
    },
    // Cho phép cả polling và websocket transports
    transports: ['polling', 'websocket'],
    // Tăng timeout cho Render free tier (có thể sleep)
    pingTimeout: 60000,
    pingInterval: 25000
  })

  io.on('connection', (socket) => {
    console.log('New client connected:', socket.id)
    inviteUserToBoardSocket(socket)

    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id)
    })
  })

  const listening = once(server, 'listening')
  // Môi trường production (cụ thể hiện tại support Render.com)
  if (env.BUILD_MODE === 'production') {
    // Dùng server.listen thay vì app.listen vì lúc này server đẫ bao gồm eexpress app + socket.io
    server.listen(env.PORT, () => {
      console.log(
        `3. Production: Hello ${env.AUTHOR}, Back-end Server is running successfully at Port: ${process.env.PORT}`
      )
    })
  } else {
    // Môi trường local dev
    // Dùng server.listen thay vì app.listen vì lúc này server đẫ bao gồm eexpress app + socket.io
    server.listen(env.LOCAL_DEV_APP_PORT, env.LOCAL_DEV_APP_HOST, () => {
      console.log(
        `3. Local DEV: Hello ${env.AUTHOR}, Back-end Server is running successfully at Host ${env.LOCAL_DEV_APP_HOST} and Port: ${env.LOCAL_DEV_APP_PORT}`
      )
    })
  }

  await listening
  let shuttingDown = false
  const shutdown = async (exitCode) => {
    if (shuttingDown) return
    shuttingDown = true
    process.exitCode = exitCode
    console.log('4. Server is shutting down...')
    const timeout = setTimeout(() => {
      console.error('Server shutdown timed out.')
      process.exit(1)
    }, 10000).unref()

    try {
      await io.close()
    } finally {
      try {
        await CLOSE_DB()
        console.log('5. Disconnected from MongoDB.')
      } finally {
        clearTimeout(timeout)
      }
    }
  }

  const signals = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143, SIGBREAK: 149 }
  for (const [signal, exitCode] of Object.entries(signals)) {
    process.on(signal, () => {
      shutdown(exitCode).catch((error) => {
        console.error('Error shutting down the server:', error)
        process.exitCode = 1
      })
    })
  }
}

// chỉ khi kết nối đến db thành công thì mới start server back-end lên
try {
  console.log('1. Connecting to MongoDB Atlas...')
  await CONNECT_DB()
  console.log('2. Connected to MongoDB Atlas!')
  await userModel.ensureIndexes().catch((error) => {
    if (error.code === 11000) {
      throw new Error('Cannot enforce unique user emails. Resolve duplicate user records before starting the server.')
    }
    throw error
  })
  await START_SERVER()
} catch (error) {
  console.error('Error starting the server:', error)
  process.exitCode = 1
  await CLOSE_DB()
}
