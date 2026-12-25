<script setup>
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

// P0-09 临时落地页：保证登录/注册后可跳转 /groups 并验证刷新保持登录；完整「我的小组」由 P0-10 实现
const router = useRouter()
const auth = useAuthStore()

function handleLogout() {
  auth.logout()
  router.replace('/login')
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <h1>我的小组</h1>
      <div class="user-area">
        <span>{{ auth.user?.displayName || auth.user?.username || '已登录' }}</span>
        <el-button link type="primary" @click="handleLogout">退出登录</el-button>
      </div>
    </header>
    <el-empty description="我的小组页面将在 P0-10 实现" />
  </div>
</template>

<style scoped>
.page {
  max-width: 1080px;
  margin: 0 auto;
  padding: 24px 16px;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
}

.page-header h1 {
  margin: 0;
  font-size: 20px;
}

.user-area {
  display: flex;
  align-items: center;
  gap: 12px;
  color: #606266;
}
</style>
