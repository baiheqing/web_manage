// 任务状态机唯一来源（总体规划 §4.3 / AGENTS §4.1）
// 纯规则模块：不访问数据库、不依赖 Express，可独立单测。
// 路由与 service 不得散写状态迁移判断，只能调用本模块。

export const TASK_STATUSES = Object.freeze(['TODO', 'DOING', 'DONE'])
export const ACTOR_ROLES = Object.freeze(['LEADER', 'MEMBER'])

// 唯一合法迁移表（§4.3）：其余组合一律不允许
// leader             → 组长（groups.owner_id === 当前用户）可执行
// assignee           → 该任务负责人（组员身份）可执行
// requiresDeliverable → 目标 DONE 时需要生效的 deliverable（由 service 按「本次请求或库中已有」判断）
// clearsCompletedAt   → 打回 DONE→DOING 时清空 completed_at（保留 deliverable）
export const TRANSITION_TABLE = Object.freeze([
  Object.freeze({
    from: 'TODO',
    to: 'DOING',
    leader: true,
    assignee: true,
    requiresDeliverable: false,
    clearsCompletedAt: false,
  }),
  Object.freeze({
    from: 'DOING',
    to: 'DONE',
    leader: true,
    assignee: true,
    requiresDeliverable: true,
    clearsCompletedAt: false,
  }),
  Object.freeze({
    from: 'DONE',
    to: 'DOING',
    leader: true,
    assignee: false,
    requiresDeliverable: false,
    clearsCompletedAt: true,
  }),
])

// 错误文案（§5.1 / §4.3 补充）
export const STATE_MESSAGES = Object.freeze({
  INVALID_TRANSITION: '当前状态不允许该操作',
  NOT_LEADER: '仅组长可执行该操作',
  NOT_ASSIGNEE: '只能操作自己负责的任务',
  DONE_LOCKED: '已完成任务不可修改，请联系组长',
  NO_ACCESS: '无权访问该资源',
})

const isKnownStatus = (status) => TASK_STATUSES.includes(status)

const findRule = (from, to) => TRANSITION_TABLE.find((rule) => rule.from === from && rule.to === to)

// 身份（组长 / 负责人组员）与状态迁移是否允许；deliverable 是否齐全由 service 负责（§4.3）
export function canTransition(params) {
  if (!params || typeof params !== 'object') {
    return false
  }
  const { from, to, actorRole, isAssignee } = params
  if (!isKnownStatus(from) || !isKnownStatus(to)) {
    return false
  }
  if (!ACTOR_ROLES.includes(actorRole)) {
    return false
  }
  const rule = findRule(from, to)
  if (!rule) {
    return false
  }
  if (actorRole === 'LEADER') {
    return rule.leader === true
  }
  return rule.assignee === true && isAssignee === true
}

// 判定迁移并给出失败时的 HTTP 状态码与文案（§5.1），供 service 统一抛 AppError：
// 成功 → { allowed: true, requiresDeliverable, clearsCompletedAt }
// 失败 → { allowed: false, status, message }
export function checkTransition(params) {
  if (!params || typeof params !== 'object') {
    return { allowed: false, status: 409, message: STATE_MESSAGES.INVALID_TRANSITION }
  }
  const { from, to, actorRole, isAssignee } = params

  if (!ACTOR_ROLES.includes(actorRole)) {
    return { allowed: false, status: 403, message: STATE_MESSAGES.NO_ACCESS }
  }

  // 组员（非组长）：权限先于状态与参数校验（BR-07 / BR-08）
  if (actorRole === 'MEMBER' && isAssignee !== true) {
    if (from === 'DONE' && to === 'DOING') {
      return { allowed: false, status: 403, message: STATE_MESSAGES.NOT_LEADER }
    }
    return { allowed: false, status: 403, message: STATE_MESSAGES.NOT_ASSIGNEE }
  }

  if (!isKnownStatus(from) || !isKnownStatus(to)) {
    return { allowed: false, status: 409, message: STATE_MESSAGES.INVALID_TRANSITION }
  }

  // 任务已是 DONE 时，负责人再次提交任意状态（含 DONE）→ 409（§4.3 补充）
  if (actorRole === 'MEMBER' && from === 'DONE') {
    return { allowed: false, status: 409, message: STATE_MESSAGES.DONE_LOCKED }
  }

  const rule = findRule(from, to)
  if (!rule || !canTransition({ from, to, actorRole, isAssignee })) {
    return { allowed: false, status: 409, message: STATE_MESSAGES.INVALID_TRANSITION }
  }

  return {
    allowed: true,
    requiresDeliverable: rule.requiresDeliverable,
    clearsCompletedAt: rule.clearsCompletedAt,
  }
}

export default {
  TASK_STATUSES,
  ACTOR_ROLES,
  TRANSITION_TABLE,
  STATE_MESSAGES,
  canTransition,
  checkTransition,
}
