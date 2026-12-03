import { createHash, randomUUID } from 'node:crypto'

import bcryptjs from 'bcryptjs'
import { StatusCodes } from 'http-status-codes'

import { env } from '#src/config/environment.js'
import { userModel } from '#src/models/userModel.js'
import { CloudinaryProvider } from '#src/providers/CloudinaryProvider.js'
import { JwtProvider } from '#src/providers/JwtProvider.js'
import { sendMailProvider } from '#src/providers/SendMailProvider.js'
import { emailVerificationTemplate } from '#src/templates/emailVerification.js'
import ApiError from '#src/utils/ApiError.js'
import { EMAIL_VERIFICATION, WEBSITE_DOMAIN } from '#src/utils/constants.js'
import { pickUser } from '#src/utils/formatters.js'

const PASSWORD_HASH_ROUNDS = 8
// Keep the bcrypt work for an unknown account consistent with the configured hash cost.
const dummyPasswordHash = bcryptjs.hashSync('Unused login comparison value', PASSWORD_HASH_ROUNDS)

const hashVerificationToken = (token) =>
  createHash('sha256').update(token).digest('hex')

// Gửi email xác minh tài khoản
const sendVerificationEmail = async ({ email, username }, token) => {
  // Giữ nguyên đường dẫn và query parameters mà frontend đang sử dụng.
  try {
    const verificationUrl = new URL('/account/verification', WEBSITE_DOMAIN)
    if (
      !['http:', 'https:'].includes(verificationUrl.protocol) ||
      (env.BUILD_MODE === 'production' && verificationUrl.protocol !== 'https:') ||
      verificationUrl.username ||
      verificationUrl.password
    ) {
      throw new Error('Invalid website origin')
    }
    verificationUrl.searchParams.set('token', token)
    verificationUrl.searchParams.set('email', email)

    const html = emailVerificationTemplate({
      username,
      email,
      verificationLink: verificationUrl.href
    })
    await sendMailProvider.sendMail(email, 'Verify your email | Hwink Trello', html)
    return true
  } catch (error) {
    const status = error.response?.status
    // eslint-disable-next-line no-console
    console.error('Could not send verification email', {
      status: Number.isInteger(status) ? status : undefined,
      invalidGrant: error.response?.data?.error === 'invalid_grant',
      invalidWebsiteUrl: error.code === 'ERR_INVALID_URL'
    })
    return false
  }
}

// Đăng ký tài khoản và gửi email xác minh
const createNew = async ({ email, password }) => {
  if (await userModel.findOneByEmail(email)) {
    throw new ApiError(StatusCodes.CONFLICT, 'Email already exists!')
  }

  const nameFromEmail = email.split('@')[0]
  const hashedPassword = await bcryptjs.hash(password, PASSWORD_HASH_ROUNDS)
  const token = randomUUID()
  const now = Date.now()
  const pendingUntil = new Date(now + EMAIL_VERIFICATION.RESEND_COOLDOWN_MS)
  let createdUser

  try {
    createdUser = await userModel.createNew({
      email,
      password: hashedPassword,
      username: nameFromEmail,
      displayName: nameFromEmail,
      verifyToken: hashVerificationToken(token),
      verifyTokenExpiresAt: new Date(now + EMAIL_VERIFICATION.TOKEN_TTL_MS),
      verificationEmailPendingUntil: pendingUntil
    })
  } catch (error) {
    // Xử lý trường hợp nhiều request đăng ký cùng một email.
    if (error.code === 11000) {
      throw new ApiError(StatusCodes.CONFLICT, 'Email already exists!', {
        cause: error
      })
    }
    throw error
  }

  const verificationEmailSent = await sendVerificationEmail(createdUser, token)
  await userModel
    .finishRegistrationEmail(createdUser._id, pendingUntil, verificationEmailSent)
    .catch(() => {
      // eslint-disable-next-line no-console
      console.error('Could not update registration verification cooldown')
    })

  return { user: pickUser(createdUser), verificationEmailSent }
}

const resendVerificationEmail = async ({ email }) => {
  const attempt = new Date()
  const token = randomUUID()
  const hash = hashVerificationToken(token)
  const expiresAt = new Date(attempt.getTime() + EMAIL_VERIFICATION.TOKEN_TTL_MS)
  const user = await userModel.reserveVerificationResend(email, attempt, { hash, expiresAt })
  if (!user) {
    return
  }

  // Keep the earlier link and the stored candidate when delivery is uncertain.
  if (!(await sendVerificationEmail(user, token))) {
    return
  }

  try {
    await userModel.replaceVerificationToken(user._id, attempt, {
      verifyToken: hash,
      verifyTokenExpiresAt: expiresAt
    })
  } catch {
    // The candidate remains usable even if finalization fails.
    // eslint-disable-next-line no-console
    console.error('Could not finalize the replacement verification token')
  }
}

// Kích hoạt tài khoản bằng mã xác minh email
const verifyAccount = async ({ email, token }) => {
  const updatedUser = await userModel.activate(email, hashVerificationToken(token))

  if (updatedUser) {
    return pickUser(updatedUser)
  }

  const existUser = await userModel.findOneByEmail(email)

  if (!existUser || existUser._destroy) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
  }

  if (existUser.isActive) {
    throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account already active!')
  }

  throw new ApiError(
    StatusCodes.NOT_ACCEPTABLE,
    'Verification token is invalid or expired!',
    { code: 'VERIFICATION_TOKEN_INVALID' }
  )
}

// Xác thực tài khoản và phát hành token cho phiên đăng nhập
const login = async ({ email, password }) => {
  const user = await userModel.findOneByEmail(email)
  const isPasswordValid = await bcryptjs.compare(password, user?.password ?? dummyPasswordHash)

  if (!user || user._destroy || !isPasswordValid) {
    throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Email or password is incorrect!')
  }

  if (!user.isActive) {
    throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account is not active!', {
      code: 'ACCOUNT_VERIFICATION_REQUIRED'
    })
  }

  // Hai token có mục đích và thời hạn riêng.
  const userInfo = {
    _id: user._id,
    email: user.email
  }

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
    claims = JwtProvider.verifyToken(
      clientRefreshToken,
      env.REFRESH_TOKEN_SECRET_SIGNATURE,
      'refresh'
    )
  } catch {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      'Your session expired. Please sign in.'
    )
  }

  const user = await userModel.findOneById(claims._id)
  const remainingMs = claims.exp * 1000 - Date.now()

  if (!user?.isActive || user._destroy || remainingMs <= 0) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      'Your session expired. Please sign in.'
    )
  }

  const accessToken = await JwtProvider.generateToken(
    {
      _id: user._id,
      email: user.email,
      purpose: 'access'
    },
    env.ACCESS_TOKEN_SECRET_SIGNATURE,
    env.ACCESS_TOKEN_LIFE
  )

  return {
    accessToken,
    remainingMs
  }
}

// Cập nhật mật khẩu, ảnh đại diện hoặc tên hiển thị
const update = async (userId, reqBody, avatarBuffer) => {
  const user = await userModel.findOneById(userId)

  if (!user) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
  }

  if (!user.isActive || user._destroy) {
    throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account is not active!')
  }

  const {
    current_password: currentPassword,
    new_password: newPassword,
    displayName
  } = reqBody

  // Cập nhật mật khẩu
  if (currentPassword && newPassword) {
    const isPasswordValid = await bcryptjs.compare(currentPassword, user.password)

    if (!isPasswordValid) {
      throw new ApiError(
        StatusCodes.NOT_ACCEPTABLE,
        'Your current password is incorrect!'
      )
    }

    const password = await bcryptjs.hash(newPassword, PASSWORD_HASH_ROUNDS)

    return pickUser(await userModel.update(userId, { password }))
  }

  // Cập nhật ảnh đại diện thông qua Cloudinary
  if (avatarBuffer) {
    const { secure_url: avatar } = await CloudinaryProvider.streamUpload(
      avatarBuffer,
      'avatar_users'
    )

    return pickUser(await userModel.update(userId, { avatar }))
  }

  // Cập nhật tên hiển thị
  return pickUser(await userModel.update(userId, { displayName }))
}

export const userService = {
  createNew,
  resendVerificationEmail,
  verifyAccount,
  login,
  refreshToken,
  getSession,
  update
}
