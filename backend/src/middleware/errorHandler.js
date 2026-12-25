import { AppError } from '../lib/errors.js'
import { fail } from '../lib/response.js'

const GENERIC_500_MESSAGE = '服务器开小差了，请稍后重试' // BR-12：不外泄内部信息

// 未匹配任何路由
export function notFoundHandler(_req, res) {
  return fail(res, 404, '接口不存在')
}

// 统一错误出口（4 参签名，Express 才识别为错误中间件）
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err)
  }

  // 业务错误：状态码与文案由抛出处决定
  if (err instanceof AppError) {
    return fail(res, err.status, err.message)
  }

  // 请求体不是合法 JSON / 超出大小限制：归为参数校验失败
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    return fail(res, 400, '参数校验失败')
  }

  // 未预期异常：堆栈只进服务端日志，响应固定 500 文案
  console.error(`[error] ${req.method} ${req.originalUrl}`, err)
  return fail(res, 500, GENERIC_500_MESSAGE)
}

export default errorHandler
