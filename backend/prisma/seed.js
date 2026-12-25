import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'

// 本地执行时从 backend/.env 读取 DATABASE_URL（Node >= 20.12 内置；已有环境变量则优先）
const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env')
if (!process.env.DATABASE_URL && existsSync(envPath)) {
  process.loadEnvFile(envPath)
}

const prisma = new PrismaClient()

const DEMO_PASSWORD = 'Passw0rd1' // 演示账号全为虚构
const GROUP_NAME = '软件工程 第 3 小组'
const INVITE_CODE = 'K7M2QX'
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

async function main() {
  // BR-12：密码只存 bcrypt 哈希（cost 10），日志/输出不打印明文
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10)

  const demoUsers = [
    { username: 'leader01', displayName: '王组长' },
    { username: 'member01', displayName: '李四' },
    { username: 'member02', displayName: '张三' },
    { username: 'member03', displayName: '赵五' },
  ]

  const users = {}
  for (const u of demoUsers) {
    users[u.username] = await prisma.user.upsert({
      where: { username: u.username },
      update: { displayName: u.displayName, passwordHash },
      create: { username: u.username, displayName: u.displayName, passwordHash },
    })
  }

  // BR-02：创建者即组长（owner_id），并自动写入 group_members
  const group = await prisma.group.upsert({
    where: { inviteCode: INVITE_CODE },
    update: { name: GROUP_NAME, ownerId: users.leader01.id },
    create: { name: GROUP_NAME, inviteCode: INVITE_CODE, ownerId: users.leader01.id },
  })

  for (const u of Object.values(users)) {
    await prisma.groupMember.upsert({
      where: { groupId_userId: { groupId: group.id, userId: u.id } },
      update: {},
      create: { groupId: group.id, userId: u.id },
    })
  }

  // 日期相对执行时刻生成（§4.5）；任务无业务唯一键，按组整体重建以保证幂等
  const now = new Date()
  const taskRows = [
    {
      title: '需求规格说明书',
      assigneeId: users.member01.id,
      status: 'DOING',
      dueDate: new Date(now.getTime() - DAY),
      deliverable: null,
      completedAt: null,
    },
    {
      title: '数据库设计文档',
      assigneeId: users.member02.id,
      status: 'TODO',
      dueDate: new Date(now.getTime() + 4 * HOUR),
      deliverable: null,
      completedAt: null,
    },
    {
      title: '系统测试报告',
      assigneeId: users.member03.id,
      status: 'TODO',
      dueDate: new Date(now.getTime() + 3 * DAY),
      deliverable: null,
      completedAt: null,
    },
    {
      title: '开题汇报 PPT',
      assigneeId: users.member01.id,
      status: 'DONE',
      dueDate: new Date(now.getTime() + DAY),
      deliverable: '初稿已发群文件：开题汇报_第3组.pptx',
      completedAt: now,
    },
    {
      title: '实验三代码仓库',
      assigneeId: users.member02.id,
      status: 'DONE',
      dueDate: new Date(now.getTime() - 2 * DAY),
      deliverable: 'https://gitee.com/demo/exp3',
      completedAt: now,
    },
  ]

  await prisma.$transaction(async (tx) => {
    await tx.task.deleteMany({ where: { groupId: group.id } })
    await tx.task.createMany({
      data: taskRows.map((t) => ({
        ...t,
        groupId: group.id,
        createdBy: users.leader01.id,
        createdAt: now,
      })),
    })
  })

  const counts = await prisma.task.findMany({
    where: { groupId: group.id },
    select: { status: true },
  })
  const byStatus = counts.reduce((acc, t) => {
    acc[t.status] = (acc[t.status] ?? 0) + 1
    return acc
  }, {})

  console.log(
    `[seed] 用户 ${demoUsers.length} 个；小组「${group.name}」邀请码 ${group.inviteCode}；任务 ${counts.length} 条 ` +
      `(TODO ${byStatus.TODO ?? 0} / DOING ${byStatus.DOING ?? 0} / DONE ${byStatus.DONE ?? 0})`
  )
}

main()
  .catch((err) => {
    console.error('[seed] 失败：', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
