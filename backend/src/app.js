import express from 'express'
import config from './config.js'
import healthRoutes from './routes/health.routes.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'

const allowedOrigins = config.corsOrigin
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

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

  app.use(express.json({ limit: '100kb' }))

  app.use('/api/health', healthRoutes)

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

const app = createApp()

export default app
