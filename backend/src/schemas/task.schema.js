import { z } from 'zod'

const uintId = z.number().int().positive().max(4294967295)

// BR-05：标题 trim 后 1-60 字；负责人必须是本组成员（service 校验 400）；
// dueDate 必填合法 ISO 时间（允许过去时间，逾期场景依赖）；多余字段默认剥离
export const createTaskSchema = z.object({
  groupId: uintId,
  title: z.string().trim().min(1).max(60),
  assigneeId: uintId,
  dueDate: z.iso.datetime({ offset: true }),
})

// §4.3 / AGENTS §4.3：PATCH /status 只接受 status 与 deliverable 两个字段（strict，多余字段 400）
// deliverable trim 后 1-500 字：目标 DONE 时的空值由 service 返回 400「完成前请填写交付说明」；
// 非 DONE 目标若显式传空串/纯空格则按参数校验失败 400
export const updateTaskStatusSchema = z
  .object({
    status: z.enum(['TODO', 'DOING', 'DONE']),
    deliverable: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.deliverable !== undefined && value.deliverable.length === 0 && value.status !== 'DONE') {
      ctx.addIssue({
        code: 'custom',
        path: ['deliverable'],
        message: 'deliverable 不能为空',
      })
    }
  })
