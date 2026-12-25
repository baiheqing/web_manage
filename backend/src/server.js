import app from './app.js'
import config from './config.js'
import prisma from './lib/prisma.js'

const server = app.listen(config.port, () => {
  console.log(`[api] ClassBoard API listening on http://localhost:${config.port} (${config.nodeEnv})`)
})

// 优雅退出：先停止接收请求，再断开数据库连接
function shutdown(signal) {
  console.log(`[api] 收到 ${signal}，正在关闭...`)
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
