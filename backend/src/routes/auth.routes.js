import { Router } from 'express'
import { validateBody } from '../lib/validate.js'
import { created, ok } from '../lib/response.js'
import { registerSchema, loginSchema } from '../schemas/auth.schema.js'
import * as authService from '../services/auth.service.js'

const router = Router()

// POST /api/auth/register —— 公开，成功 201（§5.2 #1）
router.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const data = await authService.register(req.body)
    return created(res, data)
  } catch (err) {
    return next(err)
  }
})

// POST /api/auth/login —— 公开，成功 200（§5.2 #2）
router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const data = await authService.login(req.body)
    return ok(res, data)
  } catch (err) {
    return next(err)
  }
})

export default router
