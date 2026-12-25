import bcrypt from 'bcryptjs'
import prisma from '../lib/prisma.js'
import { conflict, unauthorized } from '../lib/errors.js'
import { signToken } from '../lib/auth.js'

const BCRYPT_COST = 10 // BR-12
const PUBLIC_USER_SELECT = { id: true, username: true, displayName: true }

// US01：注册成功即登录（201 { token, user }）；密码仅存 bcrypt 哈希，响应不含 password_hash
export async function register({ username, password, displayName }) {
  const existing = await prisma.user.findUnique({
    where: { username },
    select: { id: true },
  })
  if (existing) {
    throw conflict('用户名已被占用')
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST)
  let user
  try {
    user = await prisma.user.create({
      data: { username, passwordHash, displayName },
      select: PUBLIC_USER_SELECT,
    })
  } catch (err) {
    // 并发注册同名时由唯一索引兜底
    if (err?.code === 'P2002') {
      throw conflict('用户名已被占用')
    }
    throw err
  }

  return { token: signToken(user.id), user }
}

// US01 / BR-12：用户不存在与密码错误返回同一 401 文案，不区分原因
export async function login({ username, password }) {
  const record = await prisma.user.findUnique({
    where: { username },
    select: { ...PUBLIC_USER_SELECT, passwordHash: true },
  })

  const matched = record ? await bcrypt.compare(password, record.passwordHash) : false
  if (!record || !matched) {
    throw unauthorized('用户名或密码错误')
  }

  return {
    token: signToken(record.id),
    user: { id: record.id, username: record.username, displayName: record.displayName },
  }
}
