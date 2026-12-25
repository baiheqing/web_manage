// Task 视图、逾期/到期口径与未交汇总计算（§5.2 / §5.3 / BR-10 / BR-11）
// 读时计算，不落库；纯函数，可单测。
export const DAY_MS = 86400000

// BR-10：isOverdue = status !== 'DONE' && dueDate < now
//        overdueDays = isOverdue ? floor((now - dueDate) / 86400000) : 0
// BR-11：dueSoon = status !== 'DONE' && now <= dueDate <= now + 24h（与逾期互斥）
export function computeTaskTiming(task, now = new Date()) {
  const nowMs = now.getTime()
  const dueMs = new Date(task.dueDate).getTime()
  const isOverdue = task.status !== 'DONE' && dueMs < nowMs
  const overdueDays = isOverdue ? Math.floor((nowMs - dueMs) / DAY_MS) : 0
  const dueSoon = task.status !== 'DONE' && nowMs <= dueMs && dueMs <= nowMs + DAY_MS
  return { isOverdue, overdueDays, dueSoon }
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

// 接口 9 返回体（§5.3）：
// counts = {total,TODO,DOING,DONE,overdue,dueSoon}；undone = 所有 status !== 'DONE' 的任务按 dueDate ASC, id ASC
export function buildSummary({ groupId, tasks, now = new Date() }) {
  const counts = { total: tasks.length, TODO: 0, DOING: 0, DONE: 0, overdue: 0, dueSoon: 0 }
  const undone = []

  for (const task of tasks) {
    if (task.status === 'TODO' || task.status === 'DOING' || task.status === 'DONE') {
      counts[task.status] += 1
    }
    const { isOverdue, overdueDays, dueSoon } = computeTaskTiming(task, now)
    if (isOverdue) {
      counts.overdue += 1
    }
    if (dueSoon) {
      counts.dueSoon += 1
    }
    if (task.status !== 'DONE') {
      undone.push({
        taskId: task.id,
        title: task.title,
        status: task.status,
        dueDate: task.dueDate,
        overdueDays,
        isOverdue,
        dueSoon,
        assignee: { id: task.assignee.id, displayName: task.assignee.displayName },
      })
    }
  }

  undone.sort((a, b) => {
    const diff = new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
    return diff !== 0 ? diff : a.taskId - b.taskId
  })

  return { groupId, generatedAt: now, counts, undone }
}
