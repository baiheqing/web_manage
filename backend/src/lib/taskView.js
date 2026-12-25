// Task 视图与逾期口径（§5.2 / BR-10）：读时计算，不落库；纯函数，可单测。
export const DAY_MS = 86400000

// isOverdue = status !== 'DONE' && dueDate < now
// overdueDays = isOverdue ? floor((now - dueDate) / 86400000) : 0
export function computeTaskTiming(task, now = new Date()) {
  const nowMs = now.getTime()
  const dueMs = new Date(task.dueDate).getTime()
  const isOverdue = task.status !== 'DONE' && dueMs < nowMs
  const overdueDays = isOverdue ? Math.floor((nowMs - dueMs) / DAY_MS) : 0
  return { isOverdue, overdueDays }
}

// Task 对象（§5.2）：恰好 11 个字段
export function toTaskView(task, now = new Date()) {
  const { isOverdue, overdueDays } = computeTaskTiming(task, now)
  return {
    id: task.id,
    groupId: task.groupId,
    title: task.title,
    assignee: { id: task.assignee.id, displayName: task.assignee.displayName },
    dueDate: task.dueDate,
    status: task.status,
    deliverable: task.deliverable ?? null,
    completedAt: task.completedAt ?? null,
    createdAt: task.createdAt,
    isOverdue,
    overdueDays,
  }
}
