import express from 'express'
import config from './config.js'
import healthRoutes from './routes/health.routes.js'
import authRoutes from './routes/auth.routes.js'
import groupsRoutes from './routes/groups.routes.js'
import { requireAuth } from './middleware/requireAuth.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'

const allowedOrigins = config.corsOrigin
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

// 仅 3 个公开端点（§5.2 #1 #2 #10）；其余 /api 请求一律先经 requireAuth（BR-09）
const PUBLIC_API_PATHS = new Set(['/api/health', '/api/auth/register', '/api/auth/login'])

// 应用装配与路由挂载（不监听，便于 supertest 直接引入）
export function createApp() {
  const app = express()
  app.disable('x-powered-by')

  // CORS：仅放行配置的前端来源，支持逗号分隔多个
  app.use((req, res, next) => {
    const origin = req.headers.origin
    if (origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
      if (req.method === 'OPTIONS') {
        return res.sendStatus(204)
      }
    }
    return next()
  })

  // 除公开端点外，/api 请求先认证：未带/无效 token 统一 401（§5.1、T05）
  app.use('/api', (req, res, next) => {
    if (req.method === 'OPTIONS') {
      return next()
    }
    const path = `${req.baseUrl}${req.path}`.replace(/\/+$/, '').toLowerCase()
    if (PUBLIC_API_PATHS.has(path)) {
      return next()
    }
    return requireAuth(req, res, next)
  })

  app.use(express.json({ limit: '100kb' }))

  app.use('/api/health', healthRoutes)
  app.use('/api/auth', authRoutes)
  app.use('/api/groups', groupsRoutes)

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

const app = createApp()

export default app
