import jwt from 'jsonwebtoken'
import config from '../config.js'

// JWT 签发/校验唯一入口（§5.1：payload { sub: userId }，7 天过期）
export function signToken(userId) {
  return jwt.sign({}, config.jwtSecret, {
    subject: String(userId),
    expiresIn: config.jwtExpiresIn,
  })
}

export function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret)
}

export default { signToken, verifyToken }
