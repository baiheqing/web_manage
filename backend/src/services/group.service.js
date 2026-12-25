import { randomInt } from 'node:crypto'
import prisma from '../lib/prisma.js'
import { conflict, notFound } from '../lib/errors.js'
import { toTaskView, buildSummary } from '../lib/taskView.js'
import { assertGroupMember, assertLeader } from './access.service.js'

// BR-03：邀请码 6 位，字符集固定，全局唯一（冲突重生成）
export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const INVITE_LENGTH = 6
const MAX_INVITE_ATTEMPTS = 10

export function generateInviteCode() {
  let code = ''
  for (let i = 0; i < INVITE_LENGTH; i += 1) {
    code += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]
  }
  return code
}

// 组长判定：groups.owner_id === 当前用户（无 group_members.role 列）
function roleFor(group, userId) {
  return group.ownerId === userId ? 'LEADER' : 'MEMBER'
}

// 接口 3：GET /api/groups —— 仅返回自己所属小组；角色由 owner_id 计算
export async function listMyGroups(userId) {
  const memberships = await prisma.groupMember.findMany({
    where: { userId },
    select: {
      group: {
        select: { id: true, name: true, ownerId: true, _count: { select: { members: true } } },
      },
    },
  })

  return memberships
    .map(({ group }) => ({
      id: group.id,
      name: group.name,
      role: roleFor(group, userId),
      memberCount: group._count.members,
    }))
    .sort((a, b) => a.id - b.id)
}

// 接口 4：POST /api/groups —— 建组者即组长（BR-02），并自动写入 group_members
export async function createGroup({ name }, userId) {
  for (let attempt = 0; attempt < MAX_INVITE_ATTEMPTS; attempt += 1) {
    const inviteCode = generateInviteCode()
    try {
      const group = await prisma.group.create({
        data: { name, inviteCode, ownerId: userId, members: { create: { userId } } },
        select: { id: true, name: true, inviteCode: true, ownerId: true },
      })
      return { ...group, role: 'LEADER', memberCount: 1 }
    } catch (err) {
      if (err?.code === 'P2002') {
        continue // 邀请码唯一索引冲突 → 重新生成（BR-03）
      }
      throw err
    }
  }
  throw new Error('生成邀请码失败：超过重试次数')
}

// 接口 5：POST /api/groups/join —— 邀请码精确匹配；已是成员 409（BR-04）
export async function joinGroup({ inviteCode }, userId) {
  const group = await prisma.group.findUnique({
    where: { inviteCode },
    select: { id: true, name: true, inviteCode: true, ownerId: true },
  })
  if (!group) {
    throw notFound('邀请码无效')
  }

  const existing = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId } },
    select: { id: true },
  })
  if (existing) {
    throw conflict('你已在该小组中')
  }

  try {
    await prisma.groupMember.create({ data: { groupId: group.id, userId } })
  } catch (err) {
    if (err?.code === 'P2002') {
      // 并发重复加入：唯一索引 (group_id, user_id) 兜底，转为 409 而非 500
      throw conflict('你已在该小组中')
    }
    throw err
  }

  const memberCount = await prisma.groupMember.count({ where: { groupId: group.id } })
  return { ...group, role: 'MEMBER', memberCount }
}

// 接口 6：GET /api/groups/:gid —— 本组成员可看
// members 排序：组长在前，其余 id ASC；tasks 排序：dueDate ASC, id ASC
export async function getGroupDetail(rawGid, userId) {
  const group = await assertGroupMember(rawGid, userId)

  const [memberRows, taskRows] = await Promise.all([
    prisma.groupMember.findMany({
      where: { groupId: group.id },
      select: { user: { select: { id: true, displayName: true } } },
    }),
    prisma.task.findMany({
      where: { groupId: group.id },
      include: { assignee: { select: { id: true, displayName: true } } },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    }),
  ])

  const members = memberRows
    .map(({ user }) => ({ id: user.id, displayName: user.displayName, role: roleFor(group, user.id) }))
    .sort((a, b) => {
      if (a.role !== b.role) {
        return a.role === 'LEADER' ? -1 : 1
      }
      return a.id - b.id
    })

  const now = new Date()
  const tasks = taskRows.map((task) => toTaskView(task, now))

  return {
    id: group.id,
    name: group.name,
    inviteCode: group.inviteCode,
    ownerId: group.ownerId,
    myRole: roleFor(group, userId),
    members,
    tasks,
  }
}

// 接口 9：GET /api/groups/:gid/summary —— 仅组长（BR-07 / BR-08 / §5.3）
export async function getGroupSummary(rawGid, userId) {
  const group = await assertGroupMember(rawGid, userId)
  assertLeader(group, userId)

  const tasks = await prisma.task.findMany({
    where: { groupId: group.id },
    include: { assignee: { select: { id: true, displayName: true } } },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
  })
  return buildSummary({ groupId: group.id, tasks, now: new Date() })
}
