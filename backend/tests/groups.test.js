// T03（GET /api/groups 200 部分）、T06–T07、T11（小组越权与 404 顺序）与 §2.3-B 边界用例
import './helpers/env.js'
import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import prisma from '../src/lib/prisma.js'
import {
  auth,
  cleanupTestData,
  createGroup,
  createUser,
  joinGroup,
  trackGroup,
} from './helpers/factory.js'

const INVITE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
const GROUP_KEYS = ['id', 'inviteCode', 'memberCount', 'name', 'ownerId', 'role']
const LIST_KEYS = ['id', 'memberCount', 'name', 'role']
const DETAIL_KEYS = ['id', 'inviteCode', 'members', 'myRole', 'name', 'ownerId', 'tasks']
const MEMBER_KEYS = ['displayName', 'id', 'role']

afterAll(async () => {
  await cleanupTestData()
})

describe('T06 创建小组（POST /api/groups）', () => {
  it('T06 201 返回 6 位合法邀请码，创建者为 LEADER、成员数 1，出现在我的小组列表', async () => {
    const leader = await createUser('t06', '组长甲')
    const res = await request(app)
      .post('/api/groups')
      .set(auth(leader.token))
      .send({ name: '软件工程 第 6 小组' })

    expect(res.status).toBe(201)
    expect(res.body.code).toBe(0)
    expect(res.body.message).toBe('ok')
    expect(Object.keys(res.body.data).sort()).toEqual(GROUP_KEYS)
    expect(res.body.data).toMatchObject({
      name: '软件工程 第 6 小组',
      ownerId: leader.id,
      role: 'LEADER',
      memberCount: 1,
    })
    expect(typeof res.body.data.id).toBe('number')
    expect(res.body.data.inviteCode).toMatch(INVITE_RE)
    trackGroup(res.body.data.id)

    // BR-02：创建者自动写入 group_members（组长判定仍只看 groups.owner_id）
    const membership = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: res.body.data.id, userId: leader.id } },
      select: { id: true },
    })
    expect(membership).not.toBeNull()

    const list = await request(app).get('/api/groups').set(auth(leader.token))
    expect(list.status).toBe(200)
    expect(list.body.code).toBe(0)
    expect(list.body.message).toBe('ok')
    expect(Array.isArray(list.body.data)).toBe(true)
    const found = list.body.data.find((g) => g.id === res.body.data.id)
    expect(found).toEqual({
      id: res.body.data.id,
      name: '软件工程 第 6 小组',
      role: 'LEADER',
      memberCount: 1,
    })
    expect(Object.keys(found).sort()).toEqual(LIST_KEYS)
  })

  it('T06-边界 名称为空 / 纯空格 / 31 字 → 400；恰好 30 字 → 201', async () => {
    const leader = await createUser('t06b', '组长乙')
    for (const bad of ['', '   ', 'x'.repeat(31)]) {
      const res = await request(app).post('/api/groups').set(auth(leader.token)).send({ name: bad })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ code: 400, message: '参数校验失败', data: null })
    }

    const okRes = await request(app)
      .post('/api/groups')
      .set(auth(leader.token))
      .send({ name: 'y'.repeat(30) })
    expect(okRes.status).toBe(201)
    expect(okRes.body.data.name).toBe('y'.repeat(30))
    trackGroup(okRes.body.data.id)
  })

  it('T06-边界 body 注入 ownerId/role 不生效（身份只取 JWT）；未登录 401', async () => {
    const leader = await createUser('t06c', '组长丙')
    const other = await createUser('t06d', '旁人丁')

    const res = await request(app)
      .post('/api/groups')
      .set(auth(leader.token))
      .send({ name: '注入测试组', ownerId: other.id, role: 'MEMBER', memberCount: 99 })
    expect(res.status).toBe(201)
    trackGroup(res.body.data.id)
    expect(res.body.data.ownerId).toBe(leader.id)
    expect(res.body.data.role).toBe('LEADER')
    expect(res.body.data.memberCount).toBe(1)

    const row = await prisma.group.findUnique({
      where: { id: res.body.data.id },
      select: { ownerId: true },
    })
    expect(row.ownerId).toBe(leader.id)

    const noToken = await request(app).post('/api/groups').send({ name: '不该成功' })
    expect(noToken.status).toBe(401)
    expect(noToken.body).toEqual({ code: 401, message: '请先登录', data: null })
  })
})

describe('T07 邀请码加入（POST /api/groups/join）', () => {
  it('T07 加入成功 200 且成员数 +1 角色 MEMBER；重复加入 409；无效码 404', async () => {
    const leader = await createUser('t07a', '组长A')
    const member = await createUser('t07b', '组员B')
    const group = await createGroup(leader, '加入测试组')

    const joinRes = await request(app)
      .post('/api/groups/join')
      .set(auth(member.token))
      .send({ inviteCode: group.inviteCode })
    expect(joinRes.status).toBe(200)
    expect(joinRes.body.code).toBe(0)
    expect(joinRes.body.message).toBe('ok')
    expect(Object.keys(joinRes.body.data).sort()).toEqual(GROUP_KEYS)
    expect(joinRes.body.data).toMatchObject({
      id: group.id,
      name: '加入测试组',
      inviteCode: group.inviteCode,
      ownerId: leader.id,
      role: 'MEMBER',
      memberCount: 2,
    })

    const again = await request(app)
      .post('/api/groups/join')
      .set(auth(member.token))
      .send({ inviteCode: group.inviteCode })
    expect(again.status).toBe(409)
    expect(again.body).toEqual({ code: 409, message: '你已在该小组中', data: null })

    const invalid = await request(app)
      .post('/api/groups/join')
      .set(auth(member.token))
      .send({ inviteCode: 'ZZZZZZ' })
    expect(invalid.status).toBe(404)
    expect(invalid.body).toEqual({ code: 404, message: '邀请码无效', data: null })

    const detail = await request(app).get(`/api/groups/${group.id}`).set(auth(leader.token))
    expect(detail.body.data.members).toHaveLength(2)
  })

  it('T07-边界 并发重复加入只成功一次（200 + 409），绝不 500，成员只 +1', async () => {
    const leader = await createUser('t07c', '组长C')
    const member = await createUser('t07d', '组员D')
    const group = await createGroup(leader, '并发加入组')

    const [r1, r2] = await Promise.all([
      request(app).post('/api/groups/join').set(auth(member.token)).send({ inviteCode: group.inviteCode }),
      request(app).post('/api/groups/join').set(auth(member.token)).send({ inviteCode: group.inviteCode }),
    ])

    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 409])
    const success = r1.status === 200 ? r1 : r2
    const conflictRes = r1.status === 409 ? r1 : r2
    expect(success.body.code).toBe(0)
    expect(success.body.data.memberCount).toBe(2)
    expect(conflictRes.body).toEqual({ code: 409, message: '你已在该小组中', data: null })

    const count = await prisma.groupMember.count({ where: { groupId: group.id } })
    expect(count).toBe(2)
  })

  it('T07-边界 缺邀请码 400；未登录 401；一用户可加入多组且列表只返回自己所属小组', async () => {
    const leaderA = await createUser('t07e', '组长E')
    const leaderB = await createUser('t07f', '组长F')
    const member = await createUser('t07g', '组员G')
    const groupA = await createGroup(leaderA, 'A 组')
    const groupB = await createGroup(leaderB, 'B 组')

    await joinGroup(member, groupA.inviteCode)
    const list = await request(app).get('/api/groups').set(auth(member.token))
    expect(list.status).toBe(200)
    expect(list.body.data).toEqual([
      { id: groupA.id, name: 'A 组', role: 'MEMBER', memberCount: 2 },
    ])
    expect(list.body.data.some((g) => g.id === groupB.id)).toBe(false)

    const missing = await request(app).post('/api/groups/join').set(auth(member.token)).send({})
    expect(missing.status).toBe(400)
    expect(missing.body).toEqual({ code: 400, message: '参数校验失败', data: null })

    const noToken = await request(app)
      .post('/api/groups/join')
      .send({ inviteCode: groupB.inviteCode })
    expect(noToken.status).toBe(401)
    expect(noToken.body).toEqual({ code: 401, message: '请先登录', data: null })
  })
})

describe('T11 小组权限越界与 404 顺序（BR-07 / BR-08）', () => {
  it('T11 非成员访问已存在小组 → 403「无权访问该资源」；不存在 gid → 404「小组不存在」先于 403', async () => {
    const leader = await createUser('t11a', '组长H')
    const outsider = await createUser('t11b', '外人I')
    const group = await createGroup(leader, '越权测试组')

    const denied = await request(app).get(`/api/groups/${group.id}`).set(auth(outsider.token))
    expect(denied.status).toBe(403)
    expect(denied.body).toEqual({ code: 403, message: '无权访问该资源', data: null })

    const missing = await request(app).get('/api/groups/99999999').set(auth(outsider.token))
    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ code: 404, message: '小组不存在', data: null })

    const weird = await request(app).get('/api/groups/abc').set(auth(outsider.token))
    expect(weird.status).toBe(404)
    expect(weird.body).toEqual({ code: 404, message: '小组不存在', data: null })

    const noToken = await request(app).get(`/api/groups/${group.id}`)
    expect(noToken.status).toBe(401)
    expect(noToken.body).toEqual({ code: 401, message: '请先登录', data: null })
  })

  it('T11-边界 小组详情结构：组长在前、其余按 id 升序；myRole 按 owner_id 判定；成员可见', async () => {
    const leader = await createUser('t11c', '组长J')
    const m1 = await createUser('t11d', '组员K')
    const m2 = await createUser('t11e', '组员L')
    const group = await createGroup(leader, '结构测试组')
    await joinGroup(m1, group.inviteCode)
    await joinGroup(m2, group.inviteCode)

    const asMember = await request(app).get(`/api/groups/${group.id}`).set(auth(m1.token))
    expect(asMember.status).toBe(200)
    expect(asMember.body.code).toBe(0)
    expect(Object.keys(asMember.body.data).sort()).toEqual(DETAIL_KEYS)
    expect(asMember.body.data).toMatchObject({
      id: group.id,
      name: '结构测试组',
      inviteCode: group.inviteCode,
      ownerId: leader.id,
      myRole: 'MEMBER',
      tasks: [],
    })

    const memberIds = asMember.body.data.members.map((m) => m.id)
    expect(memberIds).toEqual([leader.id, ...[m1.id, m2.id].sort((a, b) => a - b)])
    expect(asMember.body.data.members[0]).toEqual({
      id: leader.id,
      displayName: '组长J',
      role: 'LEADER',
    })
    for (const member of asMember.body.data.members) {
      expect(Object.keys(member).sort()).toEqual(MEMBER_KEYS)
    }
    expect(asMember.body.data.members.slice(1).every((m) => m.role === 'MEMBER')).toBe(true)

    const asLeader = await request(app).get(`/api/groups/${group.id}`).set(auth(leader.token))
    expect(asLeader.status).toBe(200)
    expect(asLeader.body.data.myRole).toBe('LEADER')
  })
})
