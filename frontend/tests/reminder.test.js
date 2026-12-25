// 前端纯函数单测（node --test，零依赖）：utils/reminder.js（§6.3 / MVP测试文档 §2.5-3）
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_ITEMS_PER_GROUP,
  REMINDER_EMPTY,
  REMINDER_FOOTER,
  buildReminderText,
  groupUndoneTasks,
} from '../src/utils/reminder.js'

const task = (overrides = {}) => ({
  title: '任务',
  status: 'TODO',
  isOverdue: false,
  overdueDays: 0,
  dueSoon: false,
  assignee: { displayName: '李四' },
  ...overrides,
})

describe('groupUndoneTasks 分组（互斥、DONE 不参与）', () => {
  it('isOverdue → 已逾期；否则 dueSoon → 24小时内到期；其余 → 进行中', () => {
    const undone = [
      task({ title: '逾期', isOverdue: true, overdueDays: 2 }),
      task({ title: '即将', dueSoon: true }),
      task({ title: '普通' }),
    ]
    const groups = groupUndoneTasks(undone)
    assert.deepEqual(groups.overdue.map((x) => x.title), ['逾期'])
    assert.deepEqual(groups.dueSoon.map((x) => x.title), ['即将'])
    assert.deepEqual(groups.doing.map((x) => x.title), ['普通'])
    // 不修改入参
    assert.equal(undone.length, 3)
  })

  it('同时带 isOverdue 与 dueSoon 时只归入已逾期（不重复输出）', () => {
    const groups = groupUndoneTasks([task({ isOverdue: true, dueSoon: true })])
    assert.equal(groups.overdue.length, 1)
    assert.equal(groups.dueSoon.length, 0)
    assert.equal(groups.doing.length, 0)
  })

  it('DONE 任务、空值被忽略；空输入返回空三组', () => {
    const groups = groupUndoneTasks([task({ status: 'DONE', isOverdue: true }), null, task({ title: '有效' })])
    assert.equal(groups.overdue.length, 0)
    assert.equal(groups.doing.length, 1)
    assert.deepEqual(groupUndoneTasks(), { overdue: [], dueSoon: [], doing: [] })
  })
})

describe('buildReminderText 文案格式（§6.3）', () => {
  const now = new Date(2026, 11, 25, 10, 0, 0)

  it('三段齐全时逐行命中 §6.3 格式', () => {
    const undone = [
      task({ title: '需求规格说明书', status: 'DOING', isOverdue: true, overdueDays: 1, assignee: { displayName: '李四' } }),
      task({ title: '数据库设计文档', dueSoon: true, assignee: { displayName: '张三' } }),
      task({ title: '系统测试报告', assignee: { displayName: '赵五' } }),
    ]
    const text = buildReminderText({ groupName: '软件工程 第 3 小组', undone, now })
    assert.equal(
      text,
      [
        '【课业看板·催办】软件工程 第 3 小组（12-25）',
        '已逾期：李四-需求规格说明书（逾期 1 天）',
        '24小时内到期：张三-数据库设计文档',
        '进行中：赵五-系统测试报告',
        '请尽快在看板中更新状态，完成后填写交付说明。',
      ].join('\n')
    )
    assert.ok(text.endsWith(REMINDER_FOOTER))
  })

  it('空分组整行不输出，同组多项用「、」连接', () => {
    const text = buildReminderText({
      groupName: '某小组',
      undone: [task({ title: '甲任务', dueSoon: true }), task({ title: '乙任务', dueSoon: true })],
      now,
    })
    assert.equal(
      text,
      [
        '【课业看板·催办】某小组（12-25）',
        '24小时内到期：李四-甲任务、李四-乙任务',
        '请尽快在看板中更新状态，完成后填写交付说明。',
      ].join('\n')
    )
    assert.equal(text.includes('已逾期：'), false)
    assert.equal(text.includes('进行中：'), false)
  })

  it('全部未完成列表为空 → 合理空态文案，不输出 undefined', () => {
    const text = buildReminderText({ groupName: '某小组', undone: [], now })
    assert.equal(text, `【课业看板·催办】某小组（12-25）\n${REMINDER_EMPTY}`)
    assert.equal(text.includes('undefined'), false)
    assert.equal(text.includes('已逾期：'), false)
  })

  it('日期按本地时间补零（01-05）', () => {
    const text = buildReminderText({ groupName: '某小组', undone: [task()], now: new Date(2026, 0, 5, 9, 0, 0) })
    assert.ok(text.startsWith('【课业看板·催办】某小组（01-05）'))
  })
})

describe('单组超过 8 项截断口径（MVP §2.5-3 推荐口径）', () => {
  const now = new Date(2026, 11, 25, 10, 0, 0)

  it('恰好 8 项不截断；9 项列前 8 项并加「等 9 项」', () => {
    const eight = Array.from({ length: 8 }, (_, i) => task({ title: `任务${i + 1}`, isOverdue: true, overdueDays: 1 }))
    const text8 = buildReminderText({ groupName: 'G', undone: eight, now })
    const line8 = text8.split('\n')[1]
    assert.ok(line8.startsWith('已逾期：'))
    assert.equal(line8.includes('等 '), false)
    assert.equal(line8.split('、').length, 8)

    const nine = Array.from({ length: 9 }, (_, i) => task({ title: `任务${i + 1}`, isOverdue: true, overdueDays: 1 }))
    const line9 = buildReminderText({ groupName: 'G', undone: nine, now }).split('\n')[1]
    assert.ok(line9.includes('任务8'))
    assert.equal(line9.includes('任务9'), false)
    assert.ok(line9.endsWith('等 9 项'))
  })

  it('按分组各自截断：已逾期 10 项截断，进行中 2 项完整保留', () => {
    assert.equal(MAX_ITEMS_PER_GROUP, 8)
    const overdue = Array.from({ length: 10 }, (_, i) =>
      task({ title: `逾期${i + 1}`, isOverdue: true, overdueDays: 1 })
    )
    const doing = [task({ title: '进行甲' }), task({ title: '进行乙' })]
    const lines = buildReminderText({ groupName: 'G', undone: [...overdue, ...doing], now }).split('\n')
    const overdueLine = lines.find((l) => l.startsWith('已逾期：'))
    const doingLine = lines.find((l) => l.startsWith('进行中：'))
    assert.ok(overdueLine.includes('逾期1'))
    assert.ok(overdueLine.includes('逾期8'))
    assert.equal(overdueLine.includes('逾期9'), false)
    assert.ok(overdueLine.endsWith('等 10 项'))
    assert.equal(doingLine, '进行中：李四-进行甲、李四-进行乙')
  })
})
