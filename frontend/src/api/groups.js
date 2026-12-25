import http from './http.js'

// 接口 3：我的小组列表 → [{ id, name, role, memberCount }]（§5.2 #3）
export function listGroups() {
  return http.get('/groups')
}

// 接口 4：创建小组 → { id, name, inviteCode, ownerId, role, memberCount }（201）
export function createGroup(payload) {
  return http.post('/groups', payload)
}

// 接口 5：邀请码加入 → { id, name, inviteCode, ownerId, role, memberCount }
export function joinGroup(payload) {
  return http.post('/groups/join', payload)
}

// 接口 6：小组看板详情 → { id, name, inviteCode, ownerId, myRole, members, tasks }
export function getGroup(gid) {
  return http.get(`/groups/${gid}`)
}

// 接口 9：未交汇总（仅组长）→ { groupId, generatedAt, counts, undone }
export function getGroupSummary(gid) {
  return http.get(`/groups/${gid}/summary`)
}
