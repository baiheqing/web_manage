import prisma from '../lib/prisma.js'
import { AppError, badRequest, forbidden, notFound } from '../lib/errors.js'
import { parseOrThrow } from '../lib/validate.js'
import { toTaskView } from '../lib/taskView.js'
import { checkTransition } from '../domain/taskState.js'
import { createTaskSchema, updateTaskStatusSchema } from '../schemas/task.schema.js'
import {
  assertGroupMember,
  assertLeader,
  parseIdParam,
  peekIdNumber,
} from './access.service.js'

const TASK_INCLUDE = { assignee: { select: { id: true, displayName: true } } }

// 接口 7：POST /api/tasks —— 仅组长（BR-05 / BR-08）
// 校验顺序：资源存在 404 → 成员 403 → 组长 403 → zod 400 → 业务 400
export async function createTask(rawBody, userId) {
  // ① ② ③：groupId 是合法数字才做访问校验；形态非法交给 zod 报 400
  const groupIdForAccess = peekIdNumber(rawBody?.groupId)
  if (groupIdForAccess) {
    const group = await assertGroupMember(groupIdForAccess, userId)
    assertLeader(group, userId)
  }

  // ④ zod 校验
  const body = parseOrThrow(createTaskSchema, rawBody)

  // ⑤ BR-05：负责人必须是本组成员（用户不存在 / 属别组同样 400「负责人必须是本组成员」）
  const assigneeMembership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: body.groupId, userId: body.assigneeId } },
    select: { id: true },
  })
  if (!assigneeMembership) {
    throw badRequest('负责人必须是本组成员')
  }

  const task = await prisma.task.create({
    data: {
      groupId: body.groupId,
      title: body.title,
      assigneeId: body.assigneeId,
      dueDate: new Date(body.dueDate),
      createdBy: userId,
    },
    include: TASK_INCLUDE,
  })
  return toTaskView(task)
}

// 接口 8：PATCH /api/tasks/:id/status —— 负责人或组长（§4.3 / BR-06 / BR-08）
// 校验顺序：任务存在 404 → 成员 403 → 角色/负责人 403 → zod 400 → 状态机 409 → deliverable 400
export async function updateTaskStatus(rawTaskId, rawBody, userId) {
  // ① 资源存在
  const taskId = parseIdParam(rawTaskId)
  if (!taskId) {
    throw notFound('任务不存在')
  }
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      group: { select: { id: true, ownerId: true } },
      assignee: { select: { id: true, displayName: true } },
    },
  })
  if (!task) {
    throw notFound('任务不存在')
  }

  // ② 成员身份
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: task.groupId, userId } },
    select: { id: true },
  })
  if (!membership) {
    throw forbidden('无权访问该资源')
  }

  // ③ 角色/负责人权限（状态机纯规则）：403 类错误先于 zod 校验
  const actorRole = task.group.ownerId === userId ? 'LEADER' : 'MEMBER'
  const isAssignee = task.assigneeId === userId

  const preCheck = checkTransition({
    from: task.status,
    to: rawBody?.status,
    actorRole,
    isAssignee,
  })
  const { allowed: preAllowed, status: preStatus, message: preMessage } = preCheck
  if (!preAllowed && preStatus === 403) {
    throw new AppError(preStatus, preMessage)
  }

  // ④ zod 参数校验（strict）
  const body = parseOrThrow(updateTaskStatusSchema, rawBody)

  // ⑤ 状态机判定（409）
  const transition = checkTransition({
    from: task.status,
    to: body.status,
    actorRole,
    isAssignee,
  })
  if (!transition.allowed) {
    throw new AppError(transition.status, transition.message)
  }

  const data = { status: body.status }

  if (transition.requiresDeliverable) {
    // BR-06：目标 DONE 时生效的 deliverable（本次请求 trim 后 或 库中已有）不能为空
    const finalDeliverable = body.deliverable ?? (task.deliverable ? task.deliverable.trim() : '')
    if (!finalDeliverable) {
      throw badRequest('完成前请填写交付说明')
    }
    data.deliverable = finalDeliverable
    data.completedAt = new Date()
  }

  if (transition.clearsCompletedAt) {
    // DONE→DOING 打回：清空 completed_at，保留 deliverable
    data.completedAt = null
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data,
    include: TASK_INCLUDE,
  })
  return toTaskView(updated)
}
