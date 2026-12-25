import { PrismaClient } from '@prisma/client'

// 全局单例，避免重复创建连接池
export const prisma = new PrismaClient()

export default prisma
