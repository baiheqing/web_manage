// P0-07：T08–T12（任务接口 7–9、状态流转、权限越界、未交汇总）与 §2.3-C/D/E 边界用例
import './helpers/env.js'
import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import prisma from '../src/lib/prisma.js'
import { auth, cleanupTestData, createGroup, createUser, joinGroup } from './helpers/factory.js'

const HOUR = 3600000
const DAY = 86400000
const iso = (msFromNow) => new Date(Date.now() + msFromNow).toISOString()

const TASK_KEYS = [
  'assignee',
  'completedAt',
  'createdAt',
  'deliverable',
  'dueDate',
  'groupId',
  'id',
  'isOverdue',
  'overdueDays',
  'status',
  'title',
]
const SUMMARY_KEYS = ['counts', 'generatedAt', 'groupId', 'undone']
const COUNTS_KEYS = ['DOING', 'DONE', 'TODO', 'dueSoon', 'overdue', 'total']
const UNDONE_KEYS = ['assignee', 'dueDate', 'dueSoon', 'isOverdue', 'overdueDays', 'status', 'taskId', 'title']

afterAll(async () => {
  await cleanupTestData()
})

async function setupGroup(prefix, memberDisplayName = '组员') {
  const leader = await createUser(`${prefix}l`, '组长')
  const member = await createUser(`${prefix}m`, memberDisplayName)
  const group = await createGroup(leader, `${prefix} 测试组`)
  await joinGroup(member, group.inviteCode)
  return { leader, member, group }
}

function postTask(token, payload) {
  return request(app).post('/api/tasks').set(auth(token)).send(payload)
}

function patchStatus(token, taskId, payload) {
  return request(app).patch(`/api/tasks/${taskId}/status`).set(auth(token)).send(payload)
}

async function makeTask(leader, group, assignee, overrides = {}) {
  const payload = {
    groupId: group.id,
    title: '测试任务',
    assigneeId: assignee.id,
    dueDate: iso(2 * DAY),
    ...overrides,
  }
  const res = await postTask(leader.token, payload)
  if (res.status !== 201) {
    throw new Error(`makeTask 失败: ${res.status} ${JSON.stringify(res.body)}`)
  }
  return res.body.data
}

describe('T08 创建任务（POST /api/tasks）', () => {
  it('T08 组员建任务 403「仅组长可执行该操作」；负责人非本组成员 400「负责人必须是本组成员」', async () => {
    const { leader, member, group } = await setupGroup('t08a')
    const outsider = await createUser('t08o', '组外用户')

    const validPayload = {
      groupId: group.id,
      title: '需求规格说明书',
      assigneeId: member.id,
      dueDate: iso(DAY),
    }

    const byMember = await postTask(member.token, validPayload)
    expect(byMember.status).toBe(403)
    expect(byMember.body).toEqual({ code: 403, message: '仅组长可执行该操作', data: null })
    expect(await prisma.task.count({ where: { groupId: group.id } })).toBe(0)

    const byOutsiderAssignee = await postTask(leader.token, {
      ...validPayload,
      assigneeId: outsider.id,
    })
    expect(byOutsiderAssignee.status).toBe(400)
    expect(byOutsiderAssignee.body).toEqual({
      code: 400,
      message: '负责人必须是本组成员',
      data: null,
    })

    // 不存在的用户 id 同样 → 400「负责人必须是本组成员」
    const byGhostAssignee = await postTask(leader.token, {
      ...validPayload,
      assigneeId: 99999999,
    })
    expect(byGhostAssignee.status).toBe(400)
    expect(byGhostAssignee.body).toEqual({
      code: 400,
      message: '负责人必须是本组成员',
      data: null,
    })
  })

  it('T08 组长合法创建 → 201 Task（恰好 11 字段、status=TODO、assignee.displayName 正确）并同步到小组详情', async () => {
    const { leader, member, group } = await setupGroup('t08b', '李四')
    const dueDate = iso(2 * DAY)

    const res = await postTask(leader.token, {
      groupId: group.id,
      title: '需求规格说明书',
      assigneeId: member.id,
      dueDate,
    })
    expect(res.status).toBe(201)
    expect(res.body.code).toBe(0)
    expect(res.body.message).toBe('ok')
    const task = res.body.data
    expect(Object.keys(task).sort()).toEqual(TASK_KEYS)
    expect(task).toMatchObject({
      groupId: group.id,
      title: '需求规格说明书',
      assignee: { id: member.id, displayName: '李四' },
      dueDate,
      status: 'TODO',
      deliverable: null,
      completedAt: null,
      isOverdue: false,
      overdueDays: 0,
    })
    expect(typeof task.id).toBe('number')
    expect(Number.isNaN(Date.parse(task.createdAt))).toBe(false)
    expect(Object.keys(task.assignee).sort()).toEqual(['displayName', 'id'])

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row).toMatchObject({
      groupId: group.id,
      title: '需求规格说明书',
      assigneeId: member.id,
      status: 'TODO',
      createdBy: leader.id,
      deliverable: null,
      completedAt: null,
    })
    expect(row.dueDate.toISOString()).toBe(dueDate)

    const detail = await request(app).get(`/api/groups/${group.id}`).set(auth(member.token))
    expect(detail.status).toBe(200)
    const inBoard = detail.body.data.tasks.find((t) => t.id === task.id)
    expect(inBoard).toEqual(task)
  })

  it('T08-边界 标题纯空格/61 字 → 400；dueDate 非法 → 400；缺字段 → 400；过去 dueDate 允许 201；60 字标题 201', async () => {
    const { leader, member, group } = await setupGroup('t08c')
    const base = { groupId: group.id, title: '边界任务', assigneeId: member.id, dueDate: iso(DAY) }

    const badPayloads = [
      { ...base, title: '   ' },
      { ...base, title: 'x'.repeat(61) },
      { ...base, dueDate: 'not-a-date' },
      { ...base, dueDate: '2027-01-08' }, // 仅日期不是合法 ISO 时间
      { title: '缺 groupId', assigneeId: member.id, dueDate: iso(DAY) },
      { groupId: group.id, assigneeId: member.id, dueDate: iso(DAY) }, // 缺 title
    ]
    for (const payload of badPayloads) {
      const res = await postTask(leader.token, payload)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ code: 400, message: '参数校验失败', data: null })
    }
    expect(await prisma.task.count({ where: { groupId: group.id } })).toBe(0)

    // 过去时间必须允许（逾期场景依赖），按口径立即 isOverdue=true、overdueDays=0（2~3 小时）
    const pastDue = new Date(Date.now() - 3 * HOUR).toISOString()
    const pastRes = await postTask(leader.token, { ...base, title: '过去截止', dueDate: pastDue })
    expect(pastRes.status).toBe(201)
    expect(pastRes.body.data.isOverdue).toBe(true)
    expect(pastRes.body.data.overdueDays).toBe(0)

    const maxTitle = 'y'.repeat(60)
    const okRes = await postTask(leader.token, { ...base, title: maxTitle })
    expect(okRes.status).toBe(201)
    expect(okRes.body.data.title).toBe(maxTitle)
  })

  it('T08-边界 注入 status/createdBy/deliverable 被剥离：仍为 TODO 且 createdBy 为 JWT 用户', async () => {
    const { leader, member, group } = await setupGroup('t08d')
    const outsider = await createUser('t08e', '组外')

    const res = await postTask(leader.token, {
      groupId: group.id,
      title: '注入测试',
      assigneeId: member.id,
      dueDate: iso(DAY),
      status: 'DONE',
      createdBy: outsider.id,
      deliverable: '伪造交付',
      completedAt: new Date().toISOString(),
      ownerId: outsider.id,
    })
    expect(res.status).toBe(201)
    expect(res.body.data.status).toBe('TODO')
    expect(res.body.data.deliverable).toBeNull()
    expect(res.body.data.completedAt).toBeNull()

    const row = await prisma.task.findUnique({ where: { id: res.body.data.id } })
    expect(row.createdBy).toBe(leader.id)
    expect(row.status).toBe('TODO')
    expect(row.deliverable).toBeNull()
    expect(row.completedAt).toBeNull()
  })

  it('T08-边界 小组不存在 404；非成员 403；权限校验先于 zod；身份只取 JWT', async () => {
    const { leader, member, group } = await setupGroup('t08f')
    const outsider = await createUser('t08g', '外人')
    const base = { groupId: group.id, title: '越权测试', assigneeId: member.id, dueDate: iso(DAY) }

    // 不存在的小组 → 404 小组不存在
    const noGroup = await postTask(leader.token, { ...base, groupId: 99999999 })
    expect(noGroup.status).toBe(404)
    expect(noGroup.body).toEqual({ code: 404, message: '小组不存在', data: null })

    // 非成员 → 403 无权访问该资源（存在的小组）
    const nonMember = await postTask(outsider.token, base)
    expect(nonMember.status).toBe(403)
    expect(nonMember.body).toEqual({ code: 403, message: '无权访问该资源', data: null })

    // 非成员 + 非法 title：仍先 403（成员校验先于 zod）
    const nonMemberBad = await postTask(outsider.token, { ...base, title: '   ' })
    expect(nonMemberBad.status).toBe(403)
    expect(nonMemberBad.body.message).toBe('无权访问该资源')

    // 组员 + 非法 title：先 403 仅组长（角色校验先于 zod）
    const memberBad = await postTask(member.token, { ...base, title: '   ' })
    expect(memberBad.status).toBe(403)
    expect(memberBad.body.message).toBe('仅组长可执行该操作')

    // 非成员 + 不存在小组：先 404（资源存在先于成员）
    const outsiderMissing = await postTask(outsider.token, { ...base, groupId: 99999999 })
    expect(outsiderMissing.status).toBe(404)
    expect(outsiderMissing.body.message).toBe('小组不存在')

    // 未登录 401
    const noToken = await request(app).post('/api/tasks').send(base)
    expect(noToken.status).toBe(401)
    expect(noToken.body).toEqual({ code: 401, message: '请先登录', data: null })
  })
})

describe('T09 任务推进正常流程（TODO→DOING→DONE）', () => {
  it('T09 负责人 TODO→DOING 200；再 DOING→DONE 带 deliverable 200，completedAt 写入且详情同步', async () => {
    const { leader, member, group } = await setupGroup('t09a')
    const task = await makeTask(leader, group, member, { title: '开题汇报 PPT' })

    const startRes = await patchStatus(member.token, task.id, { status: 'DOING' })
    expect(startRes.status).toBe(200)
    expect(startRes.body.code).toBe(0)
    expect(startRes.body.message).toBe('ok')
    expect(Object.keys(startRes.body.data).sort()).toEqual(TASK_KEYS)
    expect(startRes.body.data).toMatchObject({
      id: task.id,
      status: 'DOING',
      deliverable: null,
      completedAt: null,
      isOverdue: false,
      overdueDays: 0,
      assignee: { id: member.id, displayName: member.displayName },
    })

    const deliverable = '初稿已发群文件：开题汇报_第3组.pptx'
    const doneRes = await patchStatus(member.token, task.id, { status: 'DONE', deliverable })
    expect(doneRes.status).toBe(200)
    expect(doneRes.body.code).toBe(0)
    expect(Object.keys(doneRes.body.data).sort()).toEqual(TASK_KEYS)
    const done = doneRes.body.data
    expect(done.status).toBe('DONE')
    expect(done.deliverable).toBe(deliverable)
    expect(typeof done.completedAt).toBe('string')
    expect(Number.isNaN(Date.parse(done.completedAt))).toBe(false)
    expect(done.isOverdue).toBe(false)
    expect(done.overdueDays).toBe(0)

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('DONE')
    expect(row.deliverable).toBe(deliverable)
    expect(row.completedAt).not.toBeNull()

    const detail = await request(app).get(`/api/groups/${group.id}`).set(auth(leader.token))
    const fromBoard = detail.body.data.tasks.find((t) => t.id === task.id)
    expect(fromBoard).toEqual(done)
  })

  it('T09-边界 deliverable 首尾空白按 trim 入库/返回；恰好 500 字允许', async () => {
    const { leader, member, group } = await setupGroup('t09b')
    const task = await makeTask(leader, group, member)
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)

    const text = 'a'.repeat(500)
    const res = await patchStatus(member.token, task.id, {
      status: 'DONE',
      deliverable: `   ${text}   `,
    })
    expect(res.status).toBe(200)
    expect(res.body.data.deliverable).toBe(text)
    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.deliverable).toBe(text)
  })
})

describe('T10 状态非法与参数（含打回后复用库中 deliverable）', () => {
  it('T10 TODO 直接提交 DONE → 409「当前状态不允许该操作」，库中状态不变', async () => {
    const { leader, member, group } = await setupGroup('t10a')
    const task = await makeTask(leader, group, member)

    const res = await patchStatus(member.token, task.id, { status: 'DONE', deliverable: '跳步交付' })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ code: 409, message: '当前状态不允许该操作', data: null })

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('TODO')
    expect(row.deliverable).toBeNull()
    expect(row.completedAt).toBeNull()
  })

  it('T10 DOING→DONE 不带 deliverable 且库中无 → 400「完成前请填写交付说明」，仍为 DOING', async () => {
    const { leader, member, group } = await setupGroup('t10b')
    const task = await makeTask(leader, group, member)
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)

    const noDeliverable = await patchStatus(member.token, task.id, { status: 'DONE' })
    expect(noDeliverable.status).toBe(400)
    expect(noDeliverable.body).toEqual({
      code: 400,
      message: '完成前请填写交付说明',
      data: null,
    })

    const blankDeliverable = await patchStatus(member.token, task.id, {
      status: 'DONE',
      deliverable: '   ',
    })
    expect(blankDeliverable.status).toBe(400)
    expect(blankDeliverable.body).toEqual({
      code: 400,
      message: '完成前请填写交付说明',
      data: null,
    })

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('DOING')
    expect(row.completedAt).toBeNull()
    expect(row.deliverable).toBeNull()
  })

  it('T10 DONE 任务负责人再次提交 DONE / DOING → 409「已完成任务不可修改，请联系组长」，库不变', async () => {
    const { leader, member, group } = await setupGroup('t10c')
    const task = await makeTask(leader, group, member)
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)
    const doneRes = await patchStatus(member.token, task.id, { status: 'DONE', deliverable: '交付 A' })
    expect(doneRes.status).toBe(200)
    const completedAt = doneRes.body.data.completedAt

    for (const payload of [{ status: 'DONE' }, { status: 'DOING' }]) {
      const res = await patchStatus(member.token, task.id, payload)
      expect(res.status).toBe(409)
      expect(res.body).toEqual({
        code: 409,
        message: '已完成任务不可修改，请联系组长',
        data: null,
      })
    }

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('DONE')
    expect(row.deliverable).toBe('交付 A')
    expect(row.completedAt.toISOString()).toBe(completedAt)
  })

  it('T10-边界 DONE 任务组长提交 DONE / TODO → 409「当前状态不允许该操作」', async () => {
    const { leader, member, group } = await setupGroup('t10d')
    const task = await makeTask(leader, group, member)
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)
    expect((await patchStatus(member.token, task.id, { status: 'DONE', deliverable: '交付 B' })).status).toBe(200)

    for (const status of ['DONE', 'TODO']) {
      const res = await patchStatus(leader.token, task.id, { status })
      expect(res.status).toBe(409)
      expect(res.body).toEqual({ code: 409, message: '当前状态不允许该操作', data: null })
    }

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('DONE')
  })

  it('T10-边界 组长打回 DONE→DOING 200：清空 completedAt、保留 deliverable；负责人再次 DONE 可不带 deliverable', async () => {
    const { leader, member, group } = await setupGroup('t10e')
    const task = await makeTask(leader, group, member)
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)
    const doneRes = await patchStatus(member.token, task.id, { status: 'DONE', deliverable: '交付 C' })
    expect(doneRes.status).toBe(200)
    const firstCompletedAt = doneRes.body.data.completedAt

    const reopen = await patchStatus(leader.token, task.id, { status: 'DOING' })
    expect(reopen.status).toBe(200)
    expect(reopen.body.data.status).toBe('DOING')
    expect(reopen.body.data.completedAt).toBeNull()
    expect(reopen.body.data.deliverable).toBe('交付 C')

    const rowAfterReopen = await prisma.task.findUnique({ where: { id: task.id } })
    expect(rowAfterReopen.completedAt).toBeNull()
    expect(rowAfterReopen.deliverable).toBe('交付 C')

    // §4.3：再次完成时库中已有 deliverable，可不带
    const redo = await patchStatus(member.token, task.id, { status: 'DONE' })
    expect(redo.status).toBe(200)
    expect(redo.body.data.status).toBe('DONE')
    expect(redo.body.data.deliverable).toBe('交付 C')
    expect(typeof redo.body.data.completedAt).toBe('string')
    expect(Number.isNaN(Date.parse(redo.body.data.completedAt))).toBe(false)
    expect(redo.body.data.completedAt).not.toBe(firstCompletedAt)
  })

  it('T10-边界 非法状态值 REVIEW/CANCELLED → 400；多余字段 → 400 且不改库；缺 status → 400', async () => {
    const { leader, member, group } = await setupGroup('t10f')
    const other = await createUser('t10g', '另一组员')
    const task = await makeTask(leader, group, member)

    for (const payload of [
      { status: 'REVIEW' },
      { status: 'CANCELLED' },
      { status: 'DOING', assigneeId: other.id },
      { status: 'DOING', userId: leader.id },
      { status: 'DOING', deliverable: '   ' }, // 非 DONE 目标传空交付说明 → 参数校验失败
      {},
    ]) {
      const res = await patchStatus(leader.token, task.id, payload)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ code: 400, message: '参数校验失败', data: null })
    }

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('TODO')
    expect(row.assigneeId).toBe(member.id)
  })

  it('T10-边界 deliverable 501 字 → 400 参数校验失败，任务不完成', async () => {
    const { leader, member, group } = await setupGroup('t10h')
    const task = await makeTask(leader, group, member)
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)

    const res = await patchStatus(member.token, task.id, {
      status: 'DONE',
      deliverable: 'b'.repeat(501),
    })
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ code: 400, message: '参数校验失败', data: null })

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('DOING')
    expect(row.completedAt).toBeNull()
  })
})

describe('T11 任务权限越界与 404 顺序（BR-07 / BR-08 / BR-09）', () => {
  it('T11 非负责人组员改他人任务 → 403「只能操作自己负责的任务」；非成员 → 403「无权访问该资源」', async () => {
    const { leader, member, group } = await setupGroup('t11a')
    const otherMember = await createUser('t11b', '另一组员')
    await joinGroup(otherMember, group.inviteCode)
    const outsider = await createUser('t11c', '组外用户')
    const task = await makeTask(leader, group, member)

    const byOtherMember = await patchStatus(otherMember.token, task.id, { status: 'DOING' })
    expect(byOtherMember.status).toBe(403)
    expect(byOtherMember.body).toEqual({
      code: 403,
      message: '只能操作自己负责的任务',
      data: null,
    })

    const byOutsider = await patchStatus(outsider.token, task.id, { status: 'DOING' })
    expect(byOutsider.status).toBe(403)
    expect(byOutsider.body).toEqual({ code: 403, message: '无权访问该资源', data: null })

    let row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('TODO')

    // DOING 任务被非负责人组员推进 → 仍 403
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)
    const byOtherMemberDone = await patchStatus(otherMember.token, task.id, {
      status: 'DONE',
      deliverable: '越权交付',
    })
    expect(byOtherMemberDone.status).toBe(403)
    expect(byOtherMemberDone.body).toEqual({
      code: 403,
      message: '只能操作自己负责的任务',
      data: null,
    })
    row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('DOING')
  })

  it('T11 非负责人组员对 DONE 任务打回 → 403「仅组长可执行该操作」', async () => {
    const { leader, member, group } = await setupGroup('t11d')
    const otherMember = await createUser('t11e', '另一组员')
    await joinGroup(otherMember, group.inviteCode)
    const task = await makeTask(leader, group, member)
    expect((await patchStatus(member.token, task.id, { status: 'DOING' })).status).toBe(200)
    expect((await patchStatus(member.token, task.id, { status: 'DONE', deliverable: '交付 D' })).status).toBe(200)

    const res = await patchStatus(otherMember.token, task.id, { status: 'DOING' })
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ code: 403, message: '仅组长可执行该操作', data: null })

    const row = await prisma.task.findUnique({ where: { id: task.id } })
    expect(row.status).toBe('DONE')
  })

  it('T11 非成员改他组真实 taskId → 403；不存在 taskId → 404「任务不存在」（先 404 后 403）', async () => {
    const { leader, member, group } = await setupGroup('t11f')
    const outsider = await createUser('t11g', '组外用户')
    const task = await makeTask(leader, group, member)

    const byOutsider = await patchStatus(outsider.token, task.id, { status: 'DOING' })
    expect(byOutsider.status).toBe(403)
    expect(byOutsider.body).toEqual({ code: 403, message: '无权访问该资源', data: null })

    for (const token of [leader.token, outsider.token]) {
      const missing = await patchStatus(token, 99999999, { status: 'DOING' })
      expect(missing.status).toBe(404)
      expect(missing.body).toEqual({ code: 404, message: '任务不存在', data: null })
    }

    const weird = await patchStatus(leader.token, 'abc', { status: 'DOING' })
    expect(weird.status).toBe(404)
    expect(weird.body).toEqual({ code: 404, message: '任务不存在', data: null })
  })

  it('T11-边界 组长可对组内任意任务（非自己负责）执行 TODO→DOING、DOING→DONE、DONE→DOING', async () => {
    const { leader, member, group } = await setupGroup('t11h')
    const task = await makeTask(leader, group, member)

    const start = await patchStatus(leader.token, task.id, { status: 'DOING' })
    expect(start.status).toBe(200)
    expect(start.body.data.status).toBe('DOING')

    const done = await patchStatus(leader.token, task.id, { status: 'DONE', deliverable: '组长代为完成' })
    expect(done.status).toBe(200)
    expect(done.body.data.status).toBe('DONE')
    expect(done.body.data.deliverable).toBe('组长代为完成')

    const reopen = await patchStatus(leader.token, task.id, { status: 'DOING' })
    expect(reopen.status).toBe(200)
    expect(reopen.body.data.status).toBe('DOING')
    expect(reopen.body.data.completedAt).toBeNull()
    expect(reopen.body.data.deliverable).toBe('组长代为完成')
  })

  it('T11-边界 小组详情 Task 恰 11 字段、tasks 按 dueDate ASC, id ASC 排序', async () => {
    const { leader, member, group } = await setupGroup('t11i')
    const t1 = await makeTask(leader, group, member, { title: '三天后', dueDate: iso(3 * DAY) })
    const t2 = await makeTask(leader, group, member, { title: '一天后 A', dueDate: iso(1 * DAY) })
    const t3 = await makeTask(leader, group, member, { title: '一天后 B', dueDate: iso(1 * DAY) })

    const res = await request(app).get(`/api/groups/${group.id}`).set(auth(member.token))
    expect(res.status).toBe(200)
    const tasks = res.body.data.tasks
    expect(tasks.map((t) => t.id)).toEqual([t2.id, t3.id, t1.id])
    for (const task of tasks) {
      expect(Object.keys(task).sort()).toEqual(TASK_KEYS)
    }
  })
})

describe('T12 未交汇总（/summary）与健康检查', () => {
  it('T12 构造逾期/24h 内到期/>24h 未完成/DONE 各 1：counts 与 undone 严格符合 §5.3', async () => {
    const { leader, member, group } = await setupGroup('t12a', '李四')
    const now = Date.now()
    const overdueDue = new Date(now - 25 * HOUR).toISOString()
    const dueSoonDue = new Date(now + 23 * HOUR).toISOString()
    const normalDue = new Date(now + 25 * HOUR).toISOString()
    const donePastDue = new Date(now - 2 * DAY).toISOString()

    const overdueTask = await makeTask(leader, group, member, { title: '已逾期任务', dueDate: overdueDue })
    const dueSoonTask = await makeTask(leader, group, member, { title: '即将到期任务', dueDate: dueSoonDue })
    const normalTask = await makeTask(leader, group, member, { title: '进行中任务', dueDate: normalDue })
    const doneTask = await makeTask(leader, group, member, { title: '已完成任务', dueDate: donePastDue })

    expect((await patchStatus(member.token, overdueTask.id, { status: 'DOING' })).status).toBe(200)
    expect((await patchStatus(member.token, doneTask.id, { status: 'DOING' })).status).toBe(200)
    expect(
      (await patchStatus(member.token, doneTask.id, { status: 'DONE', deliverable: '已完成交付' })).status
    ).toBe(200)

    const res = await request(app).get(`/api/groups/${group.id}/summary`).set(auth(leader.token))
    expect(res.status).toBe(200)
    expect(res.body.code).toBe(0)
    expect(res.body.message).toBe('ok')

    const data = res.body.data
    expect(Object.keys(data).sort()).toEqual(SUMMARY_KEYS)
    expect(data.groupId).toBe(group.id)
    expect(Number.isNaN(Date.parse(data.generatedAt))).toBe(false)
    expect(Object.keys(data.counts).sort()).toEqual(COUNTS_KEYS)
    expect(data.counts).toEqual({ total: 4, TODO: 2, DOING: 1, DONE: 1, overdue: 1, dueSoon: 1 })
    expect(data.counts.total).toBe(data.counts.TODO + data.counts.DOING + data.counts.DONE)

    // undone 只含未完成，按 dueDate ASC
    expect(Array.isArray(data.undone)).toBe(true)
    expect(data.undone.map((item) => item.taskId)).toEqual([overdueTask.id, dueSoonTask.id, normalTask.id])
    expect(data.undone.some((item) => item.taskId === doneTask.id)).toBe(false)

    for (const item of data.undone) {
      expect(Object.keys(item).sort()).toEqual(UNDONE_KEYS)
      expect(Object.keys(item.assignee).sort()).toEqual(['displayName', 'id'])
      expect(item.assignee).toEqual({ id: member.id, displayName: '李四' })
    }
    expect(data.undone[0]).toEqual({
      taskId: overdueTask.id,
      title: '已逾期任务',
      status: 'DOING',
      dueDate: overdueDue,
      overdueDays: 1,
      isOverdue: true,
      dueSoon: false,
      assignee: { id: member.id, displayName: '李四' },
    })
    expect(data.undone[1]).toEqual({
      taskId: dueSoonTask.id,
      title: '即将到期任务',
      status: 'TODO',
      dueDate: dueSoonDue,
      overdueDays: 0,
      isOverdue: false,
      dueSoon: true,
      assignee: { id: member.id, displayName: '李四' },
    })
    expect(data.undone[2]).toEqual({
      taskId: normalTask.id,
      title: '进行中任务',
      status: 'TODO',
      dueDate: normalDue,
      overdueDays: 0,
      isOverdue: false,
      dueSoon: false,
      assignee: { id: member.id, displayName: '李四' },
    })
  })

  it('T12-边界 逾期 2 小时 → isOverdue true、overdueDays 0（floor）、dueSoon false；DONE 过期不计 overdue', async () => {
    const { leader, member, group } = await setupGroup('t12b')
    const twoHoursAgo = new Date(Date.now() - 2 * HOUR).toISOString()
    const task = await makeTask(leader, group, member, { title: '刚逾期任务', dueDate: twoHoursAgo })

    const res = await request(app).get(`/api/groups/${group.id}/summary`).set(auth(leader.token))
    expect(res.status).toBe(200)
    expect(res.body.data.counts).toEqual({ total: 1, TODO: 1, DOING: 0, DONE: 0, overdue: 1, dueSoon: 0 })
    expect(res.body.data.undone).toHaveLength(1)
    expect(res.body.data.undone[0]).toMatchObject({
      taskId: task.id,
      isOverdue: true,
      overdueDays: 0,
      dueSoon: false,
      status: 'TODO',
    })
  })

  it('T12-边界 组员/非成员访问 summary 403，不存在小组 404；health 公开 200', async () => {
    const { leader, member, group } = await setupGroup('t12c')
    const outsider = await createUser('t12d', '外人')

    const byMember = await request(app).get(`/api/groups/${group.id}/summary`).set(auth(member.token))
    expect(byMember.status).toBe(403)
    expect(byMember.body).toEqual({ code: 403, message: '仅组长可执行该操作', data: null })

    const byOutsider = await request(app)
      .get(`/api/groups/${group.id}/summary`)
      .set(auth(outsider.token))
    expect(byOutsider.status).toBe(403)
    expect(byOutsider.body).toEqual({ code: 403, message: '无权访问该资源', data: null })

    const missing = await request(app).get('/api/groups/99999999/summary').set(auth(leader.token))
    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ code: 404, message: '小组不存在', data: null })

    const noToken = await request(app).get(`/api/groups/${group.id}/summary`)
    expect(noToken.status).toBe(401)
    expect(noToken.body).toEqual({ code: 401, message: '请先登录', data: null })

    const health = await request(app).get('/api/health')
    expect(health.status).toBe(200)
    expect(health.body).toEqual({ code: 0, message: 'ok', data: { status: 'ok', db: 'ok' } })
  })
})

describe('契约外路径与统一响应（G1-3）', () => {
  it('契约外端点（GET /api/tasks、GET /api/auth/me、DELETE /api/tasks/1 等）一律 404「接口不存在」', async () => {
    const user = await createUser('g13', '路人')

    const outsideCalls = [
      () => request(app).get('/api/tasks'),
      () => request(app).get('/api/auth/me'),
      () => request(app).delete('/api/tasks/1'),
      () => request(app).patch('/api/tasks/1'),
      () => request(app).put('/api/groups/1'),
    ]

    for (const call of outsideCalls) {
      const noToken = await call()
      expect(noToken.status).toBe(404)
      expect(noToken.body).toEqual({ code: 404, message: '接口不存在', data: null })

      const withToken = await call().set(auth(user.token))
      expect(withToken.status).toBe(404)
      expect(withToken.body).toEqual({ code: 404, message: '接口不存在', data: null })
    }
  })
})
