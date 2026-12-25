// P0-05：任务状态机全矩阵单测（总体规划 §4.3 / MVP测试文档 §2.4）
import { describe, expect, it } from 'vitest'
import {
  TASK_STATUSES,
  ACTOR_ROLES,
  TRANSITION_TABLE,
  STATE_MESSAGES,
  canTransition,
  checkTransition,
} from '../src/domain/taskState.js'

const leader = { actorRole: 'LEADER', isAssignee: false }
const leaderAlsoAssignee = { actorRole: 'LEADER', isAssignee: true }
const assigneeMember = { actorRole: 'MEMBER', isAssignee: true }
const otherMember = { actorRole: 'MEMBER', isAssignee: false }
const nonMember = { actorRole: 'NON_MEMBER', isAssignee: false }

const withProfile = (from, to, profile) => ({ from, to, ...profile })

describe('迁移表与常量（§4.3）', () => {
  it('状态仅 3 个、角色仅 2 个，迁移表恰好 3 条且全部冻结', () => {
    expect(TASK_STATUSES).toEqual(['TODO', 'DOING', 'DONE'])
    expect(ACTOR_ROLES).toEqual(['LEADER', 'MEMBER'])
    expect(TRANSITION_TABLE).toHaveLength(3)
    expect(TRANSITION_TABLE.map((r) => `${r.from}→${r.to}`)).toEqual(['TODO→DOING', 'DOING→DONE', 'DONE→DOING'])
    expect(Object.isFrozen(TRANSITION_TABLE)).toBe(true)
    for (const rule of TRANSITION_TABLE) {
      expect(Object.isFrozen(rule)).toBe(true)
    }
    expect(JSON.stringify(TRANSITION_TABLE)).not.toContain('REVIEW')
  })

  it('迁移附加动作标记：仅 DONE→DOING 清 completedAt，仅 DOING→DONE 需交付说明', () => {
    const byPair = Object.fromEntries(TRANSITION_TABLE.map((r) => [`${r.from}→${r.to}`, r]))
    expect(byPair['TODO→DOING'].requiresDeliverable).toBe(false)
    expect(byPair['TODO→DOING'].clearsCompletedAt).toBe(false)
    expect(byPair['DOING→DONE'].requiresDeliverable).toBe(true)
    expect(byPair['DOING→DONE'].clearsCompletedAt).toBe(false)
    expect(byPair['DONE→DOING'].requiresDeliverable).toBe(false)
    expect(byPair['DONE→DOING'].clearsCompletedAt).toBe(true)
    expect(byPair['DONE→DOING'].leader).toBe(true)
    expect(byPair['DONE→DOING'].assignee).toBe(false)
  })
})

describe('canTransition 合法迁移 × 全部身份（3 条合法迁移）', () => {
  it.each([
    // TODO → DOING：负责人或组长
    ['TODO', 'DOING', leader, true],
    ['TODO', 'DOING', leaderAlsoAssignee, true],
    ['TODO', 'DOING', assigneeMember, true],
    ['TODO', 'DOING', otherMember, false],
    ['TODO', 'DOING', nonMember, false],
    // DOING → DONE：负责人或组长（deliverable 由 service 校验）
    ['DOING', 'DONE', leader, true],
    ['DOING', 'DONE', leaderAlsoAssignee, true],
    ['DOING', 'DONE', assigneeMember, true],
    ['DOING', 'DONE', otherMember, false],
    ['DOING', 'DONE', nonMember, false],
    // DONE → DOING：仅组长（打回）
    ['DONE', 'DOING', leader, true],
    ['DONE', 'DOING', leaderAlsoAssignee, true],
    ['DONE', 'DOING', assigneeMember, false],
    ['DONE', 'DOING', otherMember, false],
    ['DONE', 'DOING', nonMember, false],
  ])('%s→%s（%o）→ %s', (from, to, profile, expected) => {
    expect(canTransition(withProfile(from, to, profile))).toBe(expected)
  })
})

describe('canTransition 其余 6 种组合（全角色一律 false）', () => {
  const invalidPairs = [
    ['TODO', 'TODO'],
    ['TODO', 'DONE'],
    ['DOING', 'TODO'],
    ['DOING', 'DOING'],
    ['DONE', 'TODO'],
    ['DONE', 'DONE'],
  ]
  const profiles = [leader, leaderAlsoAssignee, assigneeMember, otherMember, nonMember]

  it('非法组合数量 = 9 - 3 = 6', () => {
    expect(TASK_STATUSES.length * TASK_STATUSES.length - invalidPairs.length).toBe(3)
  })

  it.each(invalidPairs)('%s→%s 对全部身份均为 false', (from, to) => {
    for (const profile of profiles) {
      expect(canTransition(withProfile(from, to, profile))).toBe(false)
    }
  })
})

describe('canTransition 非法输入（未知状态 / 空值 / 未知角色）', () => {
  const base = { from: 'TODO', to: 'DOING', actorRole: 'LEADER', isAssignee: false }

  it('空值与非对象参数返回 false 而不抛错', () => {
    expect(canTransition()).toBe(false)
    expect(canTransition(null)).toBe(false)
    expect(canTransition(undefined)).toBe(false)
    expect(canTransition('TODO→DOING')).toBe(false)
    expect(canTransition(123)).toBe(false)
    expect(canTransition({})).toBe(false)
    expect(canTransition({ ...base, from: null })).toBe(false)
    expect(canTransition({ ...base, to: undefined })).toBe(false)
  })

  it('未知状态值一律 false（迁移表外状态不存在）', () => {
    for (const bad of ['REVIEW', 'CANCELLED', 'todo', 'doing', '', 'DONE ']) {
      expect(canTransition({ ...base, from: bad })).toBe(false)
      expect(canTransition({ ...base, to: bad })).toBe(false)
    }
  })

  it('未知角色或非布尔 isAssignee 一律 false', () => {
    expect(canTransition({ ...base, actorRole: 'ADMIN' })).toBe(false)
    expect(canTransition({ ...base, actorRole: undefined })).toBe(false)
    expect(canTransition({ ...base, actorRole: 'MEMBER', isAssignee: 'true' })).toBe(false)
    expect(canTransition({ ...base, actorRole: 'MEMBER', isAssignee: 1 })).toBe(false)
    expect(canTransition({ ...base, actorRole: 'MEMBER' })).toBe(false)
  })
})

describe('checkTransition 结果与 canTransition 全矩阵一致', () => {
  const profiles = [leader, leaderAlsoAssignee, assigneeMember, otherMember, nonMember]

  it('45 个组合（3×3×5）的 allowed 与 canTransition 完全一致', () => {
    let checked = 0
    for (const from of TASK_STATUSES) {
      for (const to of TASK_STATUSES) {
        for (const profile of profiles) {
          const result = checkTransition(withProfile(from, to, profile))
          expect(result.allowed).toBe(canTransition(withProfile(from, to, profile)))
          checked += 1
        }
      }
    }
    expect(checked).toBe(45)
  })

  it('允许时返回迁移附加动作标记', () => {
    expect(checkTransition(withProfile('TODO', 'DOING', assigneeMember))).toEqual({
      allowed: true,
      requiresDeliverable: false,
      clearsCompletedAt: false,
    })
    expect(checkTransition(withProfile('DOING', 'DONE', leader))).toEqual({
      allowed: true,
      requiresDeliverable: true,
      clearsCompletedAt: false,
    })
    expect(checkTransition(withProfile('DONE', 'DOING', leader))).toEqual({
      allowed: true,
      requiresDeliverable: false,
      clearsCompletedAt: true,
    })
  })
})

describe('checkTransition 失败状态码与文案（§5.1 / §4.3 / BR-07/08）', () => {
  it('非负责人组员：改他人任务 → 403「只能操作自己负责的任务」；打回 → 403「仅组长可执行该操作」', () => {
    for (const [from, to] of [
      ['TODO', 'DOING'],
      ['DOING', 'DONE'],
      ['TODO', 'DONE'],
      ['TODO', 'TODO'],
      ['DOING', 'TODO'],
      ['DOING', 'DOING'],
      ['DONE', 'DONE'],
      ['DONE', 'TODO'],
    ]) {
      expect(checkTransition(withProfile(from, to, otherMember))).toEqual({
        allowed: false,
        status: 403,
        message: '只能操作自己负责的任务',
      })
    }
    expect(checkTransition(withProfile('DONE', 'DOING', otherMember))).toEqual({
      allowed: false,
      status: 403,
      message: '仅组长可执行该操作',
    })
    expect(checkTransition(withProfile('DONE', 'DOING', otherMember)).message).toBe(STATE_MESSAGES.NOT_LEADER)
  })

  it('负责人组员对 DONE 任务再次提交任意状态（DONE / DOING / TODO）→ 409「已完成任务不可修改，请联系组长」', () => {
    for (const to of ['DONE', 'DOING', 'TODO']) {
      expect(checkTransition(withProfile('DONE', to, assigneeMember))).toEqual({
        allowed: false,
        status: 409,
        message: '已完成任务不可修改，请联系组长',
      })
    }
    expect(checkTransition(withProfile('DONE', 'DONE', assigneeMember)).message).toBe(STATE_MESSAGES.DONE_LOCKED)
  })

  it('负责人组员非法迁移（非 DONE 出发）→ 409「当前状态不允许该操作」', () => {
    for (const [from, to] of [
      ['TODO', 'TODO'],
      ['TODO', 'DONE'],
      ['DOING', 'TODO'],
      ['DOING', 'DOING'],
    ]) {
      expect(checkTransition(withProfile(from, to, assigneeMember))).toEqual({
        allowed: false,
        status: 409,
        message: '当前状态不允许该操作',
      })
    }
  })

  it('组长非法迁移（含 DONE→DONE、DONE→TODO）→ 409「当前状态不允许该操作」', () => {
    for (const [from, to] of [
      ['TODO', 'TODO'],
      ['TODO', 'DONE'],
      ['DOING', 'TODO'],
      ['DOING', 'DOING'],
      ['DONE', 'TODO'],
      ['DONE', 'DONE'],
    ]) {
      for (const profile of [leader, leaderAlsoAssignee]) {
        expect(checkTransition(withProfile(from, to, profile))).toEqual({
          allowed: false,
          status: 409,
          message: '当前状态不允许该操作',
        })
      }
    }
  })

  it('未知状态 / 未知角色 / 空参数的处理有确定结果', () => {
    expect(checkTransition(withProfile('REVIEW', 'DOING', leader))).toEqual({
      allowed: false,
      status: 409,
      message: '当前状态不允许该操作',
    })
    expect(checkTransition(withProfile('TODO', 'REVIEW', assigneeMember))).toEqual({
      allowed: false,
      status: 409,
      message: '当前状态不允许该操作',
    })
    expect(checkTransition(withProfile('TODO', 'DOING', nonMember))).toEqual({
      allowed: false,
      status: 403,
      message: '无权访问该资源',
    })
    expect(checkTransition(null)).toEqual({
      allowed: false,
      status: 409,
      message: '当前状态不允许该操作',
    })
  })
})
