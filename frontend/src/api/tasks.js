import http from './http.js'

// 接口 7：创建任务（仅组长）→ Task（201）
export function createTask(payload) {
  return http.post('/tasks', payload)
}

// 接口 8：推进任务状态（负责人或组长）→ 更新后的 Task
export function updateTaskStatus(taskId, payload) {
  return http.patch(`/tasks/${taskId}/status`, payload)
}
