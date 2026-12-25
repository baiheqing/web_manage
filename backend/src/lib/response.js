// 统一响应形态（§3.5 / §5.1）
// 成功：{ code: 0, message: "ok", data }；失败：{ code: <HTTP状态码>, message, data: null } 且 HTTP 状态码 = code

export function ok(res, data = null, status = 200) {
  return res.status(status).json({ code: 0, message: 'ok', data })
}

export function created(res, data) {
  return ok(res, data, 201)
}

export function fail(res, status, message) {
  return res.status(status).json({ code: status, message, data: null })
}

export default { ok, created, fail }
