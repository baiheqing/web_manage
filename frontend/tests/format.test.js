// 前端纯函数单测（node --test，零依赖）：utils/format.js（§6.4 / MVP测试文档 §2.5）
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  BOARD_COLUMNS,
  STATUS_META,
  canTransition,
  formatDeliverable,
  formatDueDate,
  formatOverdueText,
  getTaskActions,
  isDoneStatus,
  statusLabel,
  statusTagType,
} from '../src/utils/format.js'

const leader = { actorRole: 'LEADER', isAssignee: false }
const leaderAlsoAssignee = { actorRole: 'LEADER', isAssignee: true }
const assigneeMember = { actorRole: 'MEMBER', isAssignee: true }
const otherMember = { actorRole: 'MEMBER', isAssignee: false }
const nonMember = { actorRole: 'NON_MEMBER', isAssignee: false }
const withProfile = (from, to, profile) => ({ from, to, ...profile })

describe('状态文案 / 颜色 / 列定义（§6.2 / §6.4）', () => {
  it('TODO/DOING/DONE 的文案与 tag 颜色', () => {
    assert.equal(statusLabel('TODO'), '待开始')
    assert.equal(statusLabel('DOING'), '进行中')
    assert.equal(statusLabel('DONE'), '已完成')
    assert.equal(statusTagType('TODO'), 'info')
    assert.equal(statusTagType('DOING'), 'primary')
    assert.equal(statusTagType('DONE'), 'success')
    assert.equal(STATUS_META.DONE.label, '已完成')
    assert.equal(statusTagType('REVIEW'), 'info')
  })

  it('三列固定顺序与列头文案', () => {
    assert.deepEqual(
      BOARD_COLUMNS.map((c) => c.title),
      ['TODO 待开始', 'DOING 进行中', 'DONE 已完成']
    )
    assert.equal(isDoneStatus('DONE'), true)
    assert.equal(isDoneStatus('DOING'), false)
  })
})

describe('canTransition 与后端同矩阵（§4.3 / MVP §2.4）', () => {
  it('3 条合法迁移 × 全部身份', () => {
    const allowedCases = [
      ['TODO', 'DOING', leader, true],
      ['TODO', 'DOING', leaderAlsoAssignee, true],
      ['TODO', 'DOING', assigneeMember, true],
      ['TODO', 'DOING', otherMember, false],
      ['TODO', 'DOING', nonMember, false],
      ['DOING', 'DONE', leader, true],
      ['DOING', 'DONE', leaderAlsoAssignee, true],
      ['DOING', 'DONE', assigneeMember, true],
      ['DOING', 'DONE', otherMember, false],
      ['DOING', 'DONE', nonMember, false],
      ['DONE', 'DOING', leader, true],
      ['DONE', 'DOING', leaderAlsoAssignee, true],
      ['DONE', 'DOING', assigneeMember, false],
      ['DONE', 'DOING', otherMember, false],
      ['DONE', 'DOING', nonMember, false],
    ]
    for (const [from, to, profile, expected] of allowedCases) {
      assert.equal(canTransition(withProfile(from, to, profile)), expected, `${from}->${to} ${JSON.stringify(profile)}`)
    }
  })

  it('其余 6 种组合对全部身份均为 false', () => {
    const invalidPairs = [
      ['TODO', 'TODO'],
      ['TODO', 'DONE'],
      ['DOING', 'TODO'],
      ['DOING', 'DOING'],
      ['DONE', 'TODO'],
      ['DONE', 'DONE'],
    ]
    const profiles = [leader, leaderAlsoAssignee, assigneeMember, otherMember, nonMember]
    for (const [from, to] of invalidPairs) {
      for (const profile of profiles) {
        assert.equal(canTransition(withProfile(from, to, profile)), false, `${from}->${to}`)
      }
    }
  })

  it('非法输入安全返回 false', () => {
    const base = { from: 'TODO', to: 'DOING', actorRole: 'LEADER', isAssignee: false }
    assert.equal(canTransition(), false)
    assert.equal(canTransition(null), false)
    assert.equal(canTransition({ ...base, from: 'REVIEW' }), false)
    assert.equal(canTransition({ ...base, to: 'REVIEW' }), false)
    assert.equal(canTransition({ ...base, actorRole: 'ADMIN' }), false)
    assert.equal(canTransition({ ...base, actorRole: 'MEMBER', isAssignee: 'true' }), false)
  })
})

describe('getTaskActions 按钮显隐矩阵（角色 + 负责人 + 状态）', () => {
  it('组长：TODO 可开始、DOING 可完成、DONE 可打回', () => {
    assert.deepEqual(getTaskActions({ status: 'TODO', actorRole: 'LEADER', isAssignee: false }), {
      canStart: true,
      canFinish: false,
      canReopen: false,
    })
    assert.deepEqual(getTaskActions({ status: 'DOING', actorRole: 'LEADER', isAssignee: false }), {
      canStart: false,
      canFinish: true,
      canReopen: false,
    })
    assert.deepEqual(getTaskActions({ status: 'DONE', actorRole: 'LEADER', isAssignee: false }), {
      canStart: false,
      canFinish: false,
      canReopen: true,
    })
  })

  it('负责人组员：TODO 可开始、DOING 可完成、DONE 无任何操作', () => {
    assert.deepEqual(getTaskActions({ status: 'TODO', actorRole: 'MEMBER', isAssignee: true }), {
      canStart: true,
      canFinish: false,
      canReopen: false,
    })
    assert.deepEqual(getTaskActions({ status: 'DOING', actorRole: 'MEMBER', isAssignee: true }), {
      canStart: false,
      canFinish: true,
      canReopen: false,
    })
    assert.deepEqual(getTaskActions({ status: 'DONE', actorRole: 'MEMBER', isAssignee: true }), {
      canStart: false,
      canFinish: false,
      canReopen: false,
    })
  })

  it('非负责人组员 / 非成员：任何状态均无按钮', () => {
    const none = { canStart: false, canFinish: false, canReopen: false }
    for (const status of ['TODO', 'DOING', 'DONE']) {
      assert.deepEqual(getTaskActions({ status, actorRole: 'MEMBER', isAssignee: false }), none)
      assert.deepEqual(getTaskActions({ status, actorRole: 'NON_MEMBER', isAssignee: false }), none)
    }
  })
})

describe('日期 / 逾期 / 交付说明显示', () => {
  it('formatDueDate 本地展示 MM-DD HH:mm；空值/非法为 -', () => {
    const local = new Date(2026, 11, 26, 23, 59, 0)
    assert.equal(formatDueDate(local.toISOString()), '12-26 23:59')
    const jan5 = new Date(2026, 0, 5, 8, 7, 0)
    assert.equal(formatDueDate(jan5.toISOString()), '01-05 08:07')
    assert.equal(formatDueDate(null), '-')
    assert.equal(formatDueDate('not-a-date'), '-')
  })

  it('formatOverdueText 仅 isOverdue 时输出「逾期 N 天」', () => {
    assert.equal(formatOverdueText({ isOverdue: false, overdueDays: 0 }), '')
    assert.equal(formatOverdueText({ isOverdue: true, overdueDays: 1 }), '逾期 1 天')
    // 与后端一致：逾期不足 1 天 floor 后为 0
    assert.equal(formatOverdueText({ isOverdue: true, overdueDays: 0 }), '逾期 0 天')
    assert.equal(formatOverdueText(null), '')
  })

  it('formatDeliverable 超过 40 字截断并加省略号', () => {
    const forty = 'a'.repeat(40)
    const fortyOne = 'b'.repeat(41)
    assert.equal(formatDeliverable(forty), forty)
    assert.equal(formatDeliverable(fortyOne), `${'b'.repeat(40)}…`)
    assert.equal(formatDeliverable(''), '')
    assert.equal(formatDeliverable(null), '')
    assert.equal(formatDeliverable('一二三四五六', 4), '一二三四…')
  })
})
