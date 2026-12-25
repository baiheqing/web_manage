import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 本地开发/测试从 backend/.env 读取；已设置的环境变量优先（process.loadEnvFile 不覆盖已有值）
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envPath = path.join(backendRoot, '.env')
if (existsSync(envPath)) {
  process.loadEnvFile(envPath)
}

function required(name) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`缺少必需的环境变量：${name}`)
  }
  return value
}

export const config = Object.freeze({
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
})

export default config
