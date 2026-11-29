/* eslint-disable no-useless-catch */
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

const createNew = async (reqBody) => {
  const { email, password } = reqBody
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

const verifyAccount = async (reqBody) => {
  const { email, token } = reqBody
  const updatedUser = await userModel.activate(email, token)
  if (updatedUser) return pickUser(updatedUser)

  const existUser = await userModel.findOneByEmail(email)
  if (!existUser) throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
  if (existUser.isActive) throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account already active!')
  throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Verification token is invalid!')
}

const login = async (reqBody) => {
  try {
    // Query user trong DB
    const existUser = await userModel.findOneByEmail(reqBody.email)

    // Các bước kiểm tra cần thiết
    if (!existUser) throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
    if (!existUser.isActive)
      throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account is not active!')
    if (!bcryptjs.compareSync(reqBody.password, existUser.password)) {
      throw new ApiError(
        StatusCodes.NOT_ACCEPTABLE,
        'Your email or password is incorrect!'
      )
    }

    /**
     * Nếu mọi thứ ok thì bắt đầu tạo tokens đăng nhập để trả về cho phía FE
     */
    // Tạo thông tin để đính kèm trong JWT Token bao gồm _id và email của user
    const userInfo = {
      _id: existUser._id,
      email: existUser.email
    }
    // Tạo ra 2 loại token, accessToken và refreshToken để trả về phía FE
    const accessToken = await JwtProvider.generateToken(
      userInfo,
      env.ACCESS_TOKEN_SECRET_SIGNATURE,
      env.ACCESS_TOKEN_LIFE
    )

    const refreshToken = await JwtProvider.generateToken(
      userInfo,
      env.REFRESH_TOKEN_SECRET_SIGNATURE,
      env.REFRESH_TOKEN_LIFE
    )
    // Trả về thông tin của user kèm theo 2 cái token vừa tạo ra
    return {
      accessToken,
      refreshToken,
      ...pickUser(existUser)
    }
  } catch (error) {
    throw error
  }
}

const refreshToken = async (clientRefreshToken) => {
  try {
    // verify (giải mã) cái refresh token xem có hợp lệ không
    const refreshTokenDecoded = await JwtProvider.verifyToken(
      clientRefreshToken,
      env.REFRESH_TOKEN_SECRET_SIGNATURE
    )

    // Vì chỉ lưu những thông tin unique và cố định user trong token rồi => có thể lấy luôn từ decoded ra, tiết kiệm query vào DB để lấy data mới
    const userInfo = {
      _id: refreshTokenDecoded._id,
      email: refreshTokenDecoded.email
    }

    // Tạo accessToken mới
    const accessToken = await JwtProvider.generateToken(
      userInfo,
      env.ACCESS_TOKEN_SECRET_SIGNATURE,
      env.ACCESS_TOKEN_LIFE
    )

    return { accessToken }
  } catch (error) {
    throw error
  }
}

const update = async (userId, reqBody, userAvatarFile) => {
  try {
    // Query user trong DB và kiểm tra cho chắc chắn
    const existUser = await userModel.findOneById(userId)
    if (!existUser) throw new ApiError(StatusCodes.NOT_FOUND, 'Account not found!')
    if (!existUser.isActive)
      throw new ApiError(StatusCodes.NOT_ACCEPTABLE, 'Account is not active!')

    // Khởi tạo kết quả updated User ban đầu là empty
    let updatedUser = {}
    // Trường hợp change password
    if (reqBody.current_password && reqBody.new_password) {
      // Kiểm tra current_password có đúng không
      if (!bcryptjs.compareSync(reqBody.current_password, existUser.password)) {
        throw new ApiError(
          StatusCodes.NOT_ACCEPTABLE,
          'Your current password is incorrect!'
        )
      }
      // Nếu current_password đúng thì mới cho phép update
      updatedUser = await userModel.update(userId, {
        password: bcryptjs.hashSync(reqBody.new_password, 8)
      })
    } else if (userAvatarFile) {
      // Trường hợp update file lên Cloud Storage, cụ thể Cloudinary
      const uploadResult = await CloudinaryProvider.streamUpload(
        userAvatarFile.buffer,
        'avatar_users'
      )
      // Lưu lại URL (secure_url) trả về từ Cloudinary vào database
      updatedUser = await userModel.update(userId, {
        avatar: uploadResult.secure_url
      })
    } else {
      // Trường hợp update thông tin đơn thuần
      updatedUser = await userModel.update(userId, reqBody)
    }
    return pickUser(updatedUser)
  } catch (error) {
    throw error
  }
}

export const userService = {
  createNew,
  verifyAccount,
  login,
  refreshToken,
  update
}
