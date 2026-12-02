import { StatusCodes } from 'http-status-codes'
import ms from 'ms'

import { env } from '#src/config/environment.js'
import { userService } from '#src/services/userService.js'

const secureCookies =
  env.BUILD_MODE !== 'dev' || env.WEBSITE_DOMAIN_DEV?.startsWith('https:')

const accessCookie = {
  httpOnly: true,
  secure: secureCookies,
  sameSite: secureCookies ? 'none' : 'lax',
  path: '/'
}
const refreshCookie = { ...accessCookie, path: '/v1/users' }

// Đăng ký tài khoản
const createNew = async (req, res) => {
  const createdUser = await userService.createNew(req.body)
  res.status(StatusCodes.CREATED).json(createdUser)
}

// Xác minh email và kích hoạt tài khoản
const verifyAccount = async (req, res) => {
  const result = await userService.verifyAccount(req.body)
  res.status(StatusCodes.OK).json(result)
}

// Đăng nhập và lưu token vào cookie
const login = async (req, res) => {
  const { accessToken, refreshToken, ...user } = await userService.login(req.body)
  // Giữ access cookie hết phiên để middleware nhận ra JWT hết hạn và trả 410.
  const maxAge = ms(env.REFRESH_TOKEN_LIFE)

  res.cookie('accessToken', accessToken, { ...accessCookie, maxAge })
  // Xóa refresh cookie cũ ở đường dẫn gốc trước khi lưu cookie mới.
  res.clearCookie('refreshToken', accessCookie)
  res.cookie('refreshToken', refreshToken, { ...refreshCookie, maxAge })
  res.status(StatusCodes.OK).json(user)
}

// Xóa cookie phiên ở cả đường dẫn cũ và hiện tại
const clearSessionCookies = (res) => {
  res.clearCookie('accessToken', accessCookie)
  res.clearCookie('refreshToken', accessCookie)
  res.clearCookie('refreshToken', refreshCookie)
}

// Đăng xuất và kết thúc phiên trên trình duyệt
const logout = (req, res) => {
  clearSessionCookies(res)
  res.status(StatusCodes.OK).json({ loggedOut: true })
}

// Cấp access token mới từ refresh cookie
const refreshToken = async (req, res) => {
  try {
    const { accessToken, remainingMs } = await userService.refreshToken(
      req.cookies?.refreshToken
    )
    res.cookie('accessToken', accessToken, { ...accessCookie, maxAge: remainingMs })
    res.sendStatus(StatusCodes.NO_CONTENT)
  } catch (error) {
    if (error.statusCode === StatusCodes.FORBIDDEN) clearSessionCookies(res)
    throw error
  }
}

// Lấy thông tin tài khoản của phiên hiện tại
const getSession = async (req, res) => {
  const userId = req.jwtDecoded._id
  const user = await userService.getSession(userId)

  res.status(StatusCodes.OK).json(user)
}

// Cập nhật hồ sơ hoặc mật khẩu
const update = async (req, res) => {
  const userId = req.jwtDecoded._id
  const updatedUser = await userService.update(userId, req.body, req.file?.buffer)

  res.status(StatusCodes.OK).json(updatedUser)
}

export const userController = {
  createNew,
  verifyAccount,
  login,
  logout,
  refreshToken,
  getSession,
  update
}
