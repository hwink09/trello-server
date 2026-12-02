import { StatusCodes } from 'http-status-codes'

import { env } from '#src/config/environment.js'
import { JwtProvider } from '#src/providers/JwtProvider.js'
import ApiError from '#src/utils/ApiError.js'

const verifyAccessToken = (token) => JwtProvider.verifyToken(token, env.ACCESS_TOKEN_SECRET_SIGNATURE, 'access')

// 410 phân biệt access token hết hạn để Axios có thể refresh; token thiếu hoặc không hợp lệ trả 401.
const isAuthorized = (req, res, next) => {
  try {
    req.jwtDecoded = verifyAccessToken(req.cookies?.accessToken)
    next()
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return next(new ApiError(StatusCodes.GONE, 'Session token expired. Please refresh your session.'))
    }
    next(new ApiError(StatusCodes.UNAUTHORIZED, 'Please sign in.'))
  }
}

export const authMiddleware = { isAuthorized, verifyAccessToken }
