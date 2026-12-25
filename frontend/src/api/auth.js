import http from './http.js'

// 接口 1：注册（201 返回 { token, user }，注册即登录）
export function register(payload) {
  return http.post('/auth/register', payload)
}

// 接口 2：登录（200 返回 { token, user }）
export function login(payload) {
  return http.post('/auth/login', payload)
}
