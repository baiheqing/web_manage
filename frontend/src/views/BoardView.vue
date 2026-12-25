<script setup>
import { useRoute, useRouter } from 'vue-router'

// P0-09 临时占位：保证 /groups/:gid 路由可达；看板页由 P0-11 实现
const route = useRoute()
const router = useRouter()
</script>

<template>
  <div class="page">
    <el-page-header title="返回我的小组" content="小组看板" @back="router.push('/groups')" />
    <el-empty :description="`小组看板页面将在 P0-11 实现（小组 ID：${route.params.gid}）`" />
  </div>
</template>

<style scoped>
.page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px 16px;
}
</style>
