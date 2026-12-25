import axios from 'axios'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'

// 所有请求唯一出口（§6.4 / AGENTS §4.4）：组件内不得直接使用 axios
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000,
})

let redirecting = false

// 请求拦截：自动携带 Bearer token（身份只由服务端从 JWT 取）
http.interceptors.request.use((config) => {
  const auth = useAuthStore()
  if (auth.token) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = `Bearer ${auth.token}`
  }
  return config
})

// 统一错误对象：保留 HTTP 状态码供页面区分 403/404 等状态
function createError(message, status) {
  const error = new Error(message)
  if (status) {
    error.status = status
  }
  return error
}

function handleUnauthorized(message) {
  if (redirecting) {
    return
  }
  redirecting = true
  const auth = useAuthStore()
  auth.logout()
  ElMessage.error(message)
  if (window.location.pathname !== '/login') {
    const redirect = encodeURIComponent(window.location.pathname + window.location.search)
    window.location.assign(`/login?redirect=${redirect}`)
  } else {
    redirecting = false
  }
}

// 响应拦截：成功解包 data；code!==0 弹错并 reject；401 清 token 跳 /login（§5.1 / §6.4）
http.interceptors.response.use(
  (response) => {
    const body = response.data
    if (body && body.code === 0) {
      return body.data
    }
    const message = body?.message || '请求失败，请稍后重试'
    ElMessage.error(message)
    return Promise.reject(createError(message, body?.code || response.status))
  },
  (error) => {
    const status = error?.response?.status
    const body = error?.response?.data
    const message = body?.message || (error?.response ? '请求失败，请稍后重试' : '网络异常，请检查网络连接')
    const url = String(error?.config?.url ?? '')
    const isAuthRequest = url.startsWith('/auth/')

    // 登录/注册自身的 401 只提示文案，不跳转（避免登录页刷新丢提示）
    if (status === 401 && !isAuthRequest) {
      handleUnauthorized(message)
      return Promise.reject(createError(message, status))
    }

    ElMessage.error(message)
    return Promise.reject(createError(message, status))
  },
)

export default http
