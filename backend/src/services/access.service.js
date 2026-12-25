import prisma from '../lib/prisma.js'
import { forbidden, notFound } from '../lib/errors.js'

const MAX_UINT = 4294967295

// URL 路径参数 → 正整数 id；非法/越界返回 null（调用方按「资源不存在」→ 404 处理）
export function parseIdParam(raw) {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw > 0 && raw <= MAX_UINT ? raw : null
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    const n = Number(raw)
    return Number.isSafeInteger(n) && n > 0 && n <= MAX_UINT ? n : null
  }
  return null
}

// JSON body 中的 groupId 预取（zod 之前做资源访问校验用）：只认 number，字符串等交给 zod 报 400
export function peekIdNumber(raw) {
  return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw <= MAX_UINT ? raw : null
}

// BR-08 ①：小组存在？否 → 404「小组不存在」
export async function assertGroupExists(rawGroupId) {
  const groupId = parseIdParam(rawGroupId)
  if (!groupId) {
    throw notFound('小组不存在')
  }
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: { id: true, name: true, inviteCode: true, ownerId: true },
  })
  if (!group) {
    throw notFound('小组不存在')
  }
  return group
}

// BR-08 ②：是否本组成员？否 → 403「无权访问该资源」（必须在资源存在判断之后）
export async function assertGroupMember(rawGroupId, userId) {
  const group = await assertGroupExists(rawGroupId)
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId } },
    select: { id: true },
  })
  if (!membership) {
    throw forbidden('无权访问该资源')
  }
  return group
}

// BR-08 ③：是否组长（groups.owner_id === 当前用户）？否 → 403「仅组长可执行该操作」
export function assertLeader(group, userId) {
  if (group.ownerId !== userId) {
    throw forbidden('仅组长可执行该操作')
  }
  return group
}
