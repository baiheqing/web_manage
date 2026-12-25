import { z } from 'zod'

// BR-02 / §2.3-7：小组名 trim 后 1-30 字；多余字段默认剥离，身份只取 JWT
export const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(30),
})

// BR-04：邀请码原样提交（不忽略大小写），是否有效由 service 查库判定 404
export const joinGroupSchema = z.object({
  inviteCode: z.string().min(1).max(32),
})
