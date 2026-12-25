import { z } from 'zod'

// BR-01：用户名 3-20 位 [A-Za-z0-9_]；密码 ≥8 位且同时含字母与数字（上限 72 字节为 bcrypt 有效范围）
const usernameSchema = z
  .string()
  .min(3)
  .max(20)
  .regex(/^[A-Za-z0-9_]+$/)

const passwordSchema = z.string().min(8).max(72).regex(/[A-Za-z]/).regex(/\d/)

export const registerSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(20), // BR-01：1-20 字，trim 后判断
})

// 登录只校验必填形态：格式/存在性错误统一由 service 返回 401「用户名或密码错误」（BR-12）
export const loginSchema = z.object({
  username: z.string().min(1).max(20),
  password: z.string().min(1).max(72),
})
