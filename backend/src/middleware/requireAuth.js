import jwt from 'jsonwebtoken'
import { AppError } from '../lib/errors.js'
import { verifyToken } from '../lib/auth.js'

// 身份只来自 JWT（BR-09）：校验通过后写入 req.user.id，绝不读取 body/query 的身份字段
export function requireAuth(req, _res, next) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')
  if (!match) {
    return next(new AppError(401, '请先登录'))
  }

  try {
    const payload = verifyToken(match[1])
    const userId = Number(payload?.sub)
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new AppError(401, '请先登录'))
    }
    req.user = { id: userId }
    return next()
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return next(new AppError(401, '登录已过期，请重新登录'))
    }
    return next(new AppError(401, '请先登录'))
  }
}

export default requireAuth
