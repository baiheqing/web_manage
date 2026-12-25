import { AppError } from './errors.js'

// zod 校验工具：失败统一 400「参数校验失败」（§5.1），不返回内部细节
export function parseOrThrow(schema, data) {
  const result = schema.safeParse(data ?? {})
  if (!result.success) {
    throw new AppError(400, '参数校验失败')
  }
  return result.data
}

export function validateBody(schema) {
  return (req, _res, next) => {
    try {
      req.body = parseOrThrow(schema, req.body)
      next()
    } catch (err) {
      next(err)
    }
  }
}

export default { parseOrThrow, validateBody }
