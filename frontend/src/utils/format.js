import dayjs from 'dayjs'

// 状态文案/颜色/列定义/迁移判断/逾期与交付说明显示统一收敛处（§6.2 / §6.4 / AGENTS §4.4）
export const STATUS_META = Object.freeze({
  TODO: Object.freeze({ label: '待开始', tagType: 'info' }),
  DOING: Object.freeze({ label: '进行中', tagType: 'primary' }),
  DONE: Object.freeze({ label: '已完成', tagType: 'success' }),
})

// 三列固定顺序与列头文案
export const BOARD_COLUMNS = Object.freeze([
  Object.freeze({ status: 'TODO', title: 'TODO 待开始' }),
  Object.freeze({ status: 'DOING', title: 'DOING 进行中' }),
  Object.freeze({ status: 'DONE', title: 'DONE 已完成' }),
])

// 与后端 domain/taskState.js 同一迁移矩阵（§4.3 / MVP §2.4）：仅 3 条合法迁移
const TRANSITIONS = Object.freeze({
  'TODO:DOING': Object.freeze({ leader: true, assignee: true }),
  'DOING:DONE': Object.freeze({ leader: true, assignee: true }),
  'DONE:DOING': Object.freeze({ leader: true, assignee: false }),
})

export function statusLabel(status) {
  return STATUS_META[status]?.label ?? ''
}

export function statusTagType(status) {
  return STATUS_META[status]?.tagType ?? 'info'
}

export function isDoneStatus(status) {
  return status === 'DONE'
}

// actorRole: 'LEADER' | 'MEMBER'（即 group.myRole）；isAssignee: 当前用户是否该任务负责人
export function canTransition(params) {
  if (!params || typeof params !== 'object') return false
  const { from, to, actorRole, isAssignee } = params
  if (!STATUS_META[from] || !STATUS_META[to]) return false
  if (actorRole !== 'LEADER' && actorRole !== 'MEMBER') return false
  const rule = TRANSITIONS[`${from}:${to}`]
  if (!rule) return false
  if (actorRole === 'LEADER') return rule.leader === true
  return rule.assignee === true && isAssignee === true
}

// 卡片操作按钮显隐（开始处理 / 标记完成 / 打回）：按 角色 + 负责人 + 状态 计算
export function getTaskActions(params = {}) {
  const { status, actorRole, isAssignee } = params ?? {}
  return {
    canStart: status === 'TODO' && canTransition({ from: 'TODO', to: 'DOING', actorRole, isAssignee }),
    canFinish: status === 'DOING' && canTransition({ from: 'DOING', to: 'DONE', actorRole, isAssignee }),
    canReopen: status === 'DONE' && canTransition({ from: 'DONE', to: 'DOING', actorRole, isAssignee }),
  }
}

// 截止时间本地展示 MM-DD HH:mm（§6.2）
export function formatDueDate(iso) {
  if (!iso) return '-'
  const date = dayjs(iso)
  return date.isValid() ? date.format('MM-DD HH:mm') : '-'
}

// 逾期红 Tag 文案：仅 isOverdue 时显示（BR-10 服务端口径）
export function formatOverdueText(task) {
  if (!task?.isOverdue) return ''
  return `逾期 ${task.overdueDays} 天`
}

// DONE 交付说明截断 40 字
export function formatDeliverable(text, max = 40) {
  if (!text) return ''
  return text.length > max ? `${text.slice(0, max)}…` : text
}
