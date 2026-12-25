import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { created, ok } from '../lib/response.js'
import * as taskService from '../services/task.service.js'

const router = Router()

// 接口 7：POST /api/tasks —— 仅组长；访问顺序校验与业务规则在 task.service（BR-05 / BR-08）
router.post('/', requireAuth, async (req, res, next) => {
  try {
    return created(res, await taskService.createTask(req.body, req.user.id))
  } catch (err) {
    return next(err)
  }
})

// 接口 8：PATCH /api/tasks/:id/status —— 负责人或组长（§4.3 / BR-06）
router.patch('/:id/status', requireAuth, async (req, res, next) => {
  try {
    return ok(res, await taskService.updateTaskStatus(req.params.id, req.body, req.user.id))
  } catch (err) {
    return next(err)
  }
})

export default router
