import { Router } from 'express'
import prisma from '../lib/prisma.js'
import { ok } from '../lib/response.js'

const router = Router()

// GET /api/health —— 公开（§5.2 #10）：确认 API 与数据库均可用
router.get('/', async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    return ok(res, { status: 'ok', db: 'ok' })
  } catch (err) {
    return next(err)
  }
})

export default router
