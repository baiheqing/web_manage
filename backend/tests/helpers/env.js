import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 测试环境引导：必须作为测试文件的第一条 import，确保在 src/config.js 读取配置前生效。
// 规则：测试只允许连接 *_test 库（本机为 classboard_test），绝不对 classboard 开发库跑测试。
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const envPath = path.join(backendRoot, '.env')

process.env.NODE_ENV = 'test'

const externalUrl = process.env.DATABASE_URL
if (!existsSync(envPath) && !externalUrl) {
  throw new Error('缺少 backend/.env，且未提供 DATABASE_URL，无法初始化测试环境')
}
if (existsSync(envPath)) {
  process.loadEnvFile(envPath) // 已有环境变量优先，不被 .env 覆盖
}

const raw = process.env.DATABASE_URL
if (!raw) {
  throw new Error('缺少 DATABASE_URL，无法初始化测试环境')
}

const url = new URL(raw)
const dbName = url.pathname.replace(/^\//, '')

if (externalUrl) {
  // 外部显式指定的库必须是 *_test，否则拒绝运行
  if (!dbName.endsWith('_test')) {
    throw new Error(`测试只允许连接 *_test 库，已拒绝使用 ${dbName}`)
  }
} else if (!dbName.endsWith('_test')) {
  // 未显式指定时，按 .env 的本地开发库名派生测试库（classboard → classboard_test）
  url.pathname = `/${dbName}_test`
  process.env.DATABASE_URL = url.toString()
}
