// 业务错误：由 errorHandler 统一转为 { code, message, data: null }，HTTP 状态码 = code
export class AppError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'AppError'
    this.status = status
  }
}

export const badRequest = (message) => new AppError(400, message)
export const unauthorized = (message) => new AppError(401, message)
export const forbidden = (message) => new AppError(403, message)
export const notFound = (message) => new AppError(404, message)
export const conflict = (message) => new AppError(409, message)

export default AppError
