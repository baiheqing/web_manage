import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { validateBody } from '../lib/validate.js'
import { created, ok } from '../lib/response.js'
import { createGroupSchema, joinGroupSchema } from '../schemas/group.schema.js'
import * as groupService from '../services/group.service.js'

const router = Router()

// 接口 3：GET /api/groups —— 登录；仅返回自己所属小组
router.get('/', requireAuth, async (req, res, next) => {
  try {
    return ok(res, await groupService.listMyGroups(req.user.id))
  } catch (err) {
    return next(err)
  }
})

// 接口 4：POST /api/groups —— 登录；建组者即组长（201）
router.post('/', requireAuth, validateBody(createGroupSchema), async (req, res, next) => {
  try {
    return created(res, await groupService.createGroup(req.body, req.user.id))
  } catch (err) {
    return next(err)
  }
})

// 接口 5：POST /api/groups/join —— 登录；邀请码加入
router.post('/join', requireAuth, validateBody(joinGroupSchema), async (req, res, next) => {
  try {
    return ok(res, await groupService.joinGroup(req.body, req.user.id))
  } catch (err) {
    return next(err)
  }
})

// 接口 9：GET /api/groups/:gid/summary —— 仅组长（未交汇总）
router.get('/:gid/summary', requireAuth, async (req, res, next) => {
  try {
    return ok(res, await groupService.getGroupSummary(req.params.gid, req.user.id))
  } catch (err) {
    return next(err)
  }
})

// 接口 6：GET /api/groups/:gid —— 本组成员；先 404 后 403
router.get('/:gid', requireAuth, async (req, res, next) => {
  try {
    return ok(res, await groupService.getGroupDetail(req.params.gid, req.user.id))
  } catch (err) {
    return next(err)
  }
})

export default router
