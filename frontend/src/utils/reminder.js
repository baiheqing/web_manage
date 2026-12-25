// 催办文案纯函数（§6.3 / MVP测试文档 §2.5-3）：不依赖 Vue/DOM，可用 node --test 直接测
export const MAX_ITEMS_PER_GROUP = 8
export const REMINDER_FOOTER = '请尽快在看板中更新状态，完成后填写交付说明。'
export const REMINDER_EMPTY = '当前没有未完成任务，无需催办。'

// 三组互斥：isOverdue → 已逾期；否则 dueSoon → 24 小时内到期；其余未完成 → 进行中（DONE 不参与）
export function groupUndoneTasks(undone = []) {
  const groups = { overdue: [], dueSoon: [], doing: [] }
  for (const task of undone ?? []) {
    if (!task || task.status === 'DONE') continue
    if (task.isOverdue) groups.overdue.push(task)
    else if (task.dueSoon) groups.dueSoon.push(task)
    else groups.doing.push(task)
  }
  return groups
}

function formatReminderDate(now) {
  const date = now instanceof Date ? now : new Date(now)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${mm}-${dd}`
}

function formatItem(task, withOverdueDays) {
  const base = `${task.assignee?.displayName ?? ''}-${task.title}`
  return withOverdueDays ? `${base}（逾期 ${task.overdueDays} 天）` : base
}

// 空分组整行不输出；单组超过 8 项只列前 8 项并在行尾标注「等 N 项」（N = 该组总数）
function formatLine(label, items, withOverdueDays) {
  if (!items.length) return ''
  const shown = items.slice(0, MAX_ITEMS_PER_GROUP).map((task) => formatItem(task, withOverdueDays))
  const truncated = items.length > MAX_ITEMS_PER_GROUP ? `等 ${items.length} 项` : ''
  return `${label}：${shown.join('、')}${truncated}`
}

export function buildReminderText(input = {}) {
  const { groupName = '', undone = [], now = new Date() } = input ?? {}
  const header = `【课业看板·催办】${groupName}（${formatReminderDate(now)}）`
  const groups = groupUndoneTasks(undone)
  const lines = [
    formatLine('已逾期', groups.overdue, true),
    formatLine('24小时内到期', groups.dueSoon, false),
    formatLine('进行中', groups.doing, false),
  ].filter(Boolean)

  if (lines.length === 0) {
    return `${header}\n${REMINDER_EMPTY}`
  }
  return [header, ...lines, REMINDER_FOOTER].join('\n')
}
