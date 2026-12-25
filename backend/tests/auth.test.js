// T01–T05：认证接口（§5.2 #1 #2）与 requireAuth（§5.1、BR-01/BR-09/BR-12）
import './helpers/env.js'
import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import express from 'express'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import app from '../src/app.js'
import config from '../src/config.js'
import prisma from '../src/lib/prisma.js'
import { requireAuth } from '../src/middleware/requireAuth.js'
import { ok } from '../src/lib/response.js'

const GOOD_PASSWORD = 'GoodPass1'
const createdUsernames = []

function uniqueUsername(prefix = 't') {
  const rand = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  return `${prefix}_${rand}`.replace(/[^A-Za-z0-9_]/g, '').slice(0, 20)
}

async function registerUser(overrides = {}) {
  const username = overrides.username ?? uniqueUsername('u')
  const res = await request(app)
    .post('/api/auth/register')
    .send({ username, password: GOOD_PASSWORD, displayName: '测试用户', ...overrides })
  if (res.status === 201) {
    createdUsernames.push(username)
  }
  return res
}

afterAll(async () => {
  if (createdUsernames.length) {
    await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } })
  }
  await prisma.$disconnect()
})

describe('T01 注册正常', () => {
  it('201 返回 token 与 user，库中密码为 bcrypt 哈希而非明文', async () => {
    const username = uniqueUsername('t01')
    const res = await registerUser({ username, displayName: '王小明' })

    expect(res.status).toBe(201)
    expect(res.body.code).toBe(0)
    expect(res.body.message).toBe('ok')
    expect(res.body.data.user).toEqual({
      id: expect.any(Number),
      username,
      displayName: '王小明',
    })
    expect(typeof res.body.data.token).toBe('string')
    expect(res.body.data.token.length).toBeGreaterThan(10)

    const bodyText = JSON.stringify(res.body)
    expect(bodyText).not.toContain('passwordHash')
    expect(bodyText).not.toContain('password_hash')
    expect(bodyText).not.toContain(GOOD_PASSWORD)

    const record = await prisma.user.findUnique({ where: { username } })
    expect(record).not.toBeNull()
    expect(record.passwordHash).not.toBe(GOOD_PASSWORD)
    expect(record.passwordHash.startsWith('$2')).toBe(true)
    expect(await bcrypt.compare(GOOD_PASSWORD, record.passwordHash)).toBe(true)
  })
})

describe('T02 注册参数异常', () => {
  it('重名注册 409「用户名已被占用」', async () => {
    const first = await registerUser()
    expect(first.status).toBe(201)

    const dup = await registerUser({ username: first.body.data.user.username })
    expect(dup.status).toBe(409)
    expect(dup.body).toEqual({ code: 409, message: '用户名已被占用', data: null })
  })

  it('弱密码 / 空显示名 / 非法用户名 → 400「参数校验失败」', async () => {
    const badCases = [
      { username: uniqueUsername('t02'), password: 'Pass1', displayName: '短密码' }, // 少于 8 位
      { username: uniqueUsername('t02'), password: 'abcdefgh', displayName: '纯字母' },
      { username: uniqueUsername('t02'), password: '12345678', displayName: '纯数字' },
      { username: uniqueUsername('t02'), password: GOOD_PASSWORD, displayName: '' },
      { username: uniqueUsername('t02'), password: GOOD_PASSWORD, displayName: '   ' },
      { username: 'ab', password: GOOD_PASSWORD, displayName: '用户名过短' },
      { username: 'bad name!', password: GOOD_PASSWORD, displayName: '非法字符' },
    ]

    for (const payload of badCases) {
      const res = await request(app).post('/api/auth/register').send(payload)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ code: 400, message: '参数校验失败', data: null })
    }
  })
})

describe('T03 登录正常', () => {
  it('T03 200 返回 token 与 user，token 可通过 requireAuth、payload.sub 为用户 id 且可访问 GET /api/groups', async () => {
    const username = uniqueUsername('t03')
    const reg = await registerUser({ username, displayName: '李四' })
    expect(reg.status).toBe(201)

    const res = await request(app).post('/api/auth/login').send({ username, password: GOOD_PASSWORD })
    expect(res.status).toBe(200)
    expect(res.body.code).toBe(0)
    expect(res.body.message).toBe('ok')
    expect(res.body.data.user).toEqual({
      id: reg.body.data.user.id,
      username,
      displayName: '李四',
    })
    expect(JSON.stringify(res.body)).not.toContain('passwordHash')

    const token = res.body.data.token
    const decoded = jwt.verify(token, config.jwtSecret)
    expect(decoded.sub).toBe(String(reg.body.data.user.id))

    // 受 requireAuth 保护的探针路由：验证 token 携带的身份可用
    const probe = express()
    probe.get('/probe', requireAuth, (req, res) => ok(res, { userId: req.user.id }))
    const probeRes = await request(probe).get('/probe').set('Authorization', `Bearer ${token}`)
    expect(probeRes.status).toBe(200)
    expect(probeRes.body.data.userId).toBe(reg.body.data.user.id)

    // T03：带 token GET /api/groups → 200（P0-06 补齐；新用户尚未加入任何小组，返回空数组）
    const groupsRes = await request(app).get('/api/groups').set('Authorization', `Bearer ${token}`)
    expect(groupsRes.status).toBe(200)
    expect(groupsRes.body).toEqual({ code: 0, message: 'ok', data: [] })
  })
})

describe('T04 登录失败', () => {
  it('密码错误与用户不存在均 401，文案完全相同', async () => {
    const username = uniqueUsername('t04')
    const reg = await registerUser({ username })
    expect(reg.status).toBe(201)

    const wrongPwd = await request(app)
      .post('/api/auth/login')
      .send({ username, password: 'WrongPass9' })
    expect(wrongPwd.status).toBe(401)
    expect(wrongPwd.body).toEqual({ code: 401, message: '用户名或密码错误', data: null })

    const noUser = await request(app)
      .post('/api/auth/login')
      .send({ username: uniqueUsername('nouser'), password: GOOD_PASSWORD })
    expect(noUser.status).toBe(401)
    expect(noUser.body).toEqual({ code: 401, message: '用户名或密码错误', data: null })

    const missingField = await request(app).post('/api/auth/login').send({ username })
    expect(missingField.status).toBe(400)
    expect(missingField.body).toEqual({ code: 400, message: '参数校验失败', data: null })
  })
})

describe('T05 未登录 / 无效凭证', () => {
  it('无 token 访问 /api/groups、/api/groups/1、POST /api/tasks 全部 401', async () => {
    const requests = [
      request(app).get('/api/groups'),
      request(app).get('/api/groups/1'),
      request(app).post('/api/tasks').send({ groupId: 1, title: 'x', assigneeId: 1, dueDate: '2027-01-01T00:00:00.000Z' }),
    ]
    for (const res of await Promise.all(requests)) {
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ code: 401, message: '请先登录', data: null })
    }
  })

  it('伪造 token → 401；过期 token → 401「登录已过期，请重新登录」；health 仍公开', async () => {
    const forged = await request(app).get('/api/groups').set('Authorization', 'Bearer not-a-real-jwt')
    expect(forged.status).toBe(401)
    expect(forged.body).toEqual({ code: 401, message: '请先登录', data: null })

    const expiredToken = jwt.sign({}, config.jwtSecret, { subject: '1', expiresIn: -10 })
    const expired = await request(app).get('/api/groups').set('Authorization', `Bearer ${expiredToken}`)
    expect(expired.status).toBe(401)
    expect(expired.body).toEqual({ code: 401, message: '登录已过期，请重新登录', data: null })

    const health = await request(app).get('/api/health')
    expect(health.status).toBe(200)
    expect(health.body.data).toEqual({ status: 'ok', db: 'ok' })
  })
})
