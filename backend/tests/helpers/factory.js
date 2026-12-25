import './env.js'
import request from 'supertest'
import app from '../../src/app.js'
import prisma from '../../src/lib/prisma.js'

export const GOOD_PASSWORD = 'GoodPass1'

const createdUserIds = []
const createdGroupIds = []

export function trackUser(id) {
  createdUserIds.push(id)
}

export function trackGroup(id) {
  createdGroupIds.push(id)
}

let seq = 0

export function uniqueUsername(prefix = 'u') {
  seq += 1
  const rand = `${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`
  return `${prefix}_${rand}`.replace(/[^A-Za-z0-9_]/g, '').slice(0, 20)
}

export function auth(token) {
  return { Authorization: `Bearer ${token}` }
}

// 通过真实注册接口建用户（自建测试数据，不依赖 seed 账号）
export async function createUser(prefix = 'u', displayName = '测试用户') {
  const username = uniqueUsername(prefix)
  const res = await request(app)
    .post('/api/auth/register')
    .send({ username, password: GOOD_PASSWORD, displayName })
  if (res.status !== 201) {
    throw new Error(`createUser 失败: ${res.status} ${JSON.stringify(res.body)}`)
  }
  trackUser(res.body.data.user.id)
  return {
    id: res.body.data.user.id,
    username,
    password: GOOD_PASSWORD,
    displayName,
    token: res.body.data.token,
  }
}

export async function createGroup(leader, name = '测试小组') {
  const res = await request(app).post('/api/groups').set(auth(leader.token)).send({ name })
  if (res.status !== 201) {
    throw new Error(`createGroup 失败: ${res.status} ${JSON.stringify(res.body)}`)
  }
  trackGroup(res.body.data.id)
  return res.body.data
}

export async function joinGroup(member, inviteCode) {
  const res = await request(app)
    .post('/api/groups/join')
    .set(auth(member.token))
    .send({ inviteCode })
  if (res.status !== 200) {
    throw new Error(`joinGroup 失败: ${res.status} ${JSON.stringify(res.body)}`)
  }
  return res.body.data
}

// 只清理本测试文件创建的数据（按记录的 id），不动其它数据
export async function cleanupTestData() {
  if (createdGroupIds.length > 0) {
    await prisma.task.deleteMany({ where: { groupId: { in: createdGroupIds } } })
    await prisma.group.deleteMany({ where: { id: { in: createdGroupIds } } })
  }
  if (createdUserIds.length > 0) {
    await prisma.groupMember.deleteMany({ where: { userId: { in: createdUserIds } } })
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
  }
  await prisma.$disconnect()
}
