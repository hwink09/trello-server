// https://www.npmjs.com/package/jsonwebtoken
import JWT from 'jsonwebtoken'

/**
 * Function tạo mới token - cần 3 tham số đầu vào
 * userInfo: Những thông tin muốn đính kèm trong token
 * secretSignature: Chữ kí bí mật
 * tokenLife: Thời gian sống của token
 */
const generateToken = async (userInfo, secretSignature, tokenLife) => {
  try {
    return JWT.sign(userInfo, secretSignature, {
      algorithm: 'HS256',
      expiresIn: tokenLife
    })
  } catch (error) {
    throw new Error(error, { cause: error })
  }
}

/**
 * Function kiểm tra một token có hợp lệ hay không
 * Hợp lệ là cái token tạo ra có đúng với secretSignature hay không
 */
const verifyToken = (token, secretSignature, purpose) => {
  const claims = JWT.verify(token, secretSignature, { algorithms: ['HS256'] })
  if (
    typeof claims._id !== 'string' || !/^[a-f\d]{24}$/i.test(claims._id) ||
    typeof claims.email !== 'string' || !Number.isFinite(claims.exp) ||
    (claims.purpose !== purpose && claims.purpose !== undefined)
  ) {
    throw new JWT.JsonWebTokenError('Invalid token claims')
  }
  return claims
}

export const JwtProvider = {
  generateToken,
  verifyToken
}
