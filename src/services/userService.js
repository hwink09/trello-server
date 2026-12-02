import { randomUUID } from 'node:crypto'

import bcryptjs from 'bcryptjs'
import { StatusCodes } from 'http-status-codes'

import { env } from '#src/config/environment.js'
import { userModel } from '#src/models/userModel.js'
import { CloudinaryProvider } from '#src/providers/CloudinaryProvider.js'
import { JwtProvider } from '#src/providers/JwtProvider.js'
import { sendMailProvider } from '#src/providers/SendMailProvider.js'
import { emailVerificationTemplate } from '#src/templates/emailVerification.js'
import ApiError from '#src/utils/ApiError.js'
import { WEBSITE_DOMAIN } from '#src/utils/constants.js'
import { pickUser } from '#src/utils/formatters.js'

// Đăng ký tài khoản và gửi email xác minh
const createNew = async ({ email, password }) => {
  if (await userModel.findOneByEmail(email)) {
    throw new ApiError(StatusCodes.CONFLICT, 'Email already exist!')
  }

  const nameFromEmail = email.split('@')[0]
  const verifyToken = randomUUID()
  const verificationUrl = new URL('/account/verification', WEBSITE_DOMAIN)
  verificationUrl.searchParams.set('token', verifyToken)
  verificationUrl.searchParams.set('email', email)
  const customSubject = 'Verify your email | Hwink Trello'
  const htmlContent = emailVerificationTemplate({
    username: nameFromEmail,
    email,
    verificationLink: verificationUrl.href
  })

  let createdUser
  try {
    createdUser = await userModel.createNew({
      email,
      password: bcryptjs.hashSync(password, 8),
      username: nameFromEmail,
      displayName: nameFromEmail,
      verifyToken
    })
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(StatusCodes.CONFLICT, 'Email already exist!', { cause: error })
    }
    throw error
  }

  try {
    await sendMailProvider.sendMail(email, customSubject, htmlContent)
  } catch (error) {
    // Chỉ thu hồi đúng bản ghi đăng ký vẫn chưa kích hoạt.
    try {
      await userModel.deleteUnverified(createdUser._id, verifyToken)
    } catch (cleanupError) {
      // eslint-disable-next-line no-console
      console.error('Could not roll back unverified registration after email failure')
      throw new ApiError(StatusCodes.SERVICE_UNAVAILABLE, 'Unable to complete registration. Please contact support.', {
        cause: new AggregateError([error, cleanupError])
      })
    }
    throw error
  }

  return pickUser(createdUser)
}

// Kích hoạt tài khoản bằng mã xác minh email
const verifyAccount = async ({ email, token }) => {
  const updatedUser = await userModel.activate(email, token)
  if (updatedUser) return pickUser(updatedUser)

  const existUser = await userModel.findOneByEmail(email)
  if (!existUser) throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
  if (existUser.isActive) throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account already active!')
  throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Verification token is invalid!')
}

// Xác thực tài khoản và phát hành token cho phiên đăng nhập
const login = async ({ email, password }) => {
  const user = await userModel.findOneByEmail(email)
  if (!user) throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
  if (!user.isActive || user._destroy) {
    throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account is not active!')
  }
  if (!bcryptjs.compareSync(password, user.password)) {
    throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Your email or password is incorrect!')
  }

  // Hai token có mục đích và thời hạn riêng.
  const userInfo = { _id: user._id, email: user.email }
  const accessToken = await JwtProvider.generateToken(
    { ...userInfo, purpose: 'access' },
    env.ACCESS_TOKEN_SECRET_SIGNATURE,
    env.ACCESS_TOKEN_LIFE
  )

  const refreshToken = await JwtProvider.generateToken(
    { ...userInfo, purpose: 'refresh' },
    env.REFRESH_TOKEN_SECRET_SIGNATURE,
    env.REFRESH_TOKEN_LIFE
  )
  return {
    accessToken,
    refreshToken,
    ...pickUser(user)
  }
}

// Lấy thông tin phiên của tài khoản đang hoạt động
const getSession = async (userId) => {
  const user = await userModel.findOneById(userId)
  if (!user?.isActive || user._destroy) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Please sign in.')
  }
  return pickUser(user)
}

// Cấp access token mới trong thời hạn còn lại của phiên
const refreshToken = async (clientRefreshToken) => {
  let claims
  try {
    claims = JwtProvider.verifyToken(clientRefreshToken, env.REFRESH_TOKEN_SECRET_SIGNATURE, 'refresh')
  } catch {
    throw new ApiError(StatusCodes.FORBIDDEN, 'Your session expired. Please sign in.')
  }

  const user = await userModel.findOneById(claims._id)
  const remainingMs = claims.exp * 1000 - Date.now()
  if (!user?.isActive || user._destroy || remainingMs <= 0) {
    throw new ApiError(StatusCodes.FORBIDDEN, 'Your session expired. Please sign in.')
  }
  const accessToken = await JwtProvider.generateToken(
    { _id: user._id, email: user.email, purpose: 'access' },
    env.ACCESS_TOKEN_SECRET_SIGNATURE,
    env.ACCESS_TOKEN_LIFE
  )
  return { accessToken, remainingMs }
}

// Cập nhật mật khẩu, ảnh đại diện hoặc tên hiển thị
const update = async (userId, reqBody, avatarBuffer) => {
  const user = await userModel.findOneById(userId)
  if (!user) throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
  if (!user.isActive) {
    throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account is not active!')
  }

  const { current_password: currentPassword, new_password: newPassword, displayName } = reqBody
  if (currentPassword && newPassword) {
    if (!bcryptjs.compareSync(currentPassword, user.password)) {
      throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Your current password is incorrect!')
    }
    const password = bcryptjs.hashSync(newPassword, 8)
    return pickUser(await userModel.update(userId, { password }))
  }

  if (avatarBuffer) {
    const { secure_url: avatar } = await CloudinaryProvider.streamUpload(avatarBuffer, 'avatar_users')
    return pickUser(await userModel.update(userId, { avatar }))
  }

  return pickUser(await userModel.update(userId, { displayName }))
}

export const userService = {
  createNew,
  verifyAccount,
  login,
  refreshToken,
  getSession,
  update
}
