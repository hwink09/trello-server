import cookieParser from 'cookie-parser'

import { authMiddleware } from '#src/middlewares/authMiddleware.js'

const parseCookies = cookieParser()
const userRoom = (userId) => `user:${userId}`

export const authenticateInvitationSockets = (io) => {
  io.use((socket, next) => {
    parseCookies(socket.request, {}, (error) => {
      if (error) {
        return next(error)
      }
      try {
        const { _id, exp } = authMiddleware.verifyAccessToken(
          socket.request.cookies?.accessToken
        )
        socket.data.userId = _id
        socket.data.expiresAt = exp * 1000
        next()
      } catch {
        const authError = new Error('Sign in to receive invitations.')
        authError.data = { code: 'SESSION_REQUIRED' }
        next(authError)
      }
    })
  })

  io.on('connection', (socket) => {
    socket.join(userRoom(socket.data.userId))
    // Phiên socket hết hạn cùng JWT; client kiểm tra phiên trước khi kết nối lại.
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.expiresAt - Date.now())
    )
    socket.on('disconnect', () => clearTimeout(expiry))
  })
}

// Chỉ phát lời mời đã lưu và chỉ gửi vào room của người nhận.
export const emitBoardInvitation = (io, invitation) => {
  io.to(userRoom(invitation.inviteeId)).emit('BE_USER_INVITED_TO_BOARD', invitation)
}
