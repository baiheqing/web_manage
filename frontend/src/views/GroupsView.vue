<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { createGroup, joinGroup, listGroups } from '@/api/groups.js'
import { copyText } from '@/utils/clipboard.js'
import { useAuthStore } from '@/stores/auth.js'

const router = useRouter()
const auth = useAuthStore()
const groups = ref([])
const loading = ref(false)
const loadError = ref('')
const createVisible = ref(false)
const creating = ref(false)
const createFormRef = ref()
const createForm = reactive({ name: '' })
const createRules = {
  name: [
    { required: true, whitespace: true, message: '请输入小组名', trigger: 'blur' },
    { max: 30, message: '小组名最多 30 个字', trigger: 'blur' },
  ],
}
const resultVisible = ref(false)
const createdGroup = ref(null)
const copying = ref(false)
const joinVisible = ref(false)
const joining = ref(false)
const joinFormRef = ref()
const joinForm = reactive({ inviteCode: '' })
const joinRules = {
  inviteCode: [{ required: true, whitespace: true, message: '请输入邀请码', trigger: 'blur' }],
}

async function loadGroups() {
  loading.value = true
  loadError.value = ''
  try {
    groups.value = await listGroups()
  } catch (err) {
    loadError.value = err?.message || '加载小组失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

async function validateForm(formRef) {
  if (!formRef.value) return false
  try {
    await formRef.value.validate()
    return true
  } catch {
    return false
  }
}

function openCreate() {
  createForm.name = ''
  createVisible.value = true
}

async function submitCreate() {
  if (creating.value || !(await validateForm(createFormRef))) return
  creating.value = true
  try {
    const group = await createGroup({ name: createForm.name.trim() })
    createVisible.value = false
    createdGroup.value = group
    resultVisible.value = true
    await loadGroups()
  } catch {
    // 错误提示由 http.js 统一弹出
  } finally {
    creating.value = false
  }
}

async function copyInviteCode() {
  if (!createdGroup.value || copying.value) return
  copying.value = true
  try {
    const ok = await copyText(createdGroup.value.inviteCode)
    if (ok) ElMessage.success('邀请码已复制')
    else ElMessage.error('复制失败，请手动选择邀请码复制')
  } finally {
    copying.value = false
  }
}

function openJoin() {
  joinForm.inviteCode = ''
  joinVisible.value = true
}

async function submitJoin() {
  if (joining.value || !(await validateForm(joinFormRef))) return
  joining.value = true
  try {
    const group = await joinGroup({ inviteCode: joinForm.inviteCode.trim() })
    joinVisible.value = false
    ElMessage.success('加入成功')
    await router.push(`/groups/${group.id}`)
  } catch {
    // 404「邀请码无效」/ 409「你已在该小组中」由 http.js 统一 ElMessage.error 提示
  } finally {
    joining.value = false
  }
}

function enterGroup(gid) {
  router.push(`/groups/${gid}`)
}

function enterCreatedGroup() {
  if (!createdGroup.value) return
  resultVisible.value = false
  enterGroup(createdGroup.value.id)
}

function handleLogout() {
  auth.logout()
  router.replace('/login')
}

onMounted(loadGroups)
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
    <div class="toolbar">
      <el-button type="primary" @click="openCreate">创建小组</el-button>
      <el-button @click="openJoin">加入小组</el-button>
    </div>
    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" show-icon class="load-error">
      <el-button size="small" @click="loadGroups">重新加载</el-button>
    </el-alert>
    <div v-else v-loading="loading" class="groups-area">
      <el-empty v-if="!loading && groups.length === 0" description="还没有小组，创建一个或用邀请码加入" />
      <div v-else class="group-grid">
        <el-card v-for="group in groups" :key="group.id" class="group-card" shadow="hover" @click="enterGroup(group.id)">
          <div class="group-head">
            <h2>{{ group.name }}</h2>
            <el-tag :type="group.role === 'LEADER' ? 'warning' : 'info'" size="small">
              {{ group.role === 'LEADER' ? '组长' : '组员' }}
            </el-tag>
          </div>
          <div class="group-meta">成员 {{ group.memberCount }} 人 · 点击进入看板</div>
        </el-card>
      </div>
    </div>

    <el-dialog v-model="createVisible" title="创建小组" width="420px" :close-on-click-modal="false">
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-position="top" @submit.prevent="submitCreate">
        <el-form-item label="小组名" prop="name">
          <el-input v-model="createForm.name" maxlength="30" show-word-limit placeholder="例如：软件工程 第 3 小组" :disabled="creating" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" :disabled="creating" @click="submitCreate">创建</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="resultVisible" title="小组创建成功" width="440px" :close-on-click-modal="false">
      <template v-if="createdGroup">
        <p class="result-name">「{{ createdGroup.name }}」已创建，把邀请码发给组员即可加入：</p>
        <div class="invite-code">{{ createdGroup.inviteCode }}</div>
        <el-button type="primary" plain :loading="copying" @click="copyInviteCode">复制邀请码</el-button>
      </template>
      <template #footer>
        <el-button @click="resultVisible = false">稍后再说</el-button>
        <el-button type="primary" @click="enterCreatedGroup">进入看板</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="joinVisible" title="加入小组" width="420px" :close-on-click-modal="false">
      <el-form ref="joinFormRef" :model="joinForm" :rules="joinRules" label-position="top" @submit.prevent="submitJoin">
        <el-form-item label="邀请码" prop="inviteCode">
          <el-input v-model="joinForm.inviteCode" maxlength="32" placeholder="请输入组长提供的邀请码" :disabled="joining" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="joining" @click="joinVisible = false">取消</el-button>
        <el-button type="primary" :loading="joining" :disabled="joining" @click="submitJoin">加入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page { max-width: 1080px; margin: 0 auto; padding: 24px 16px; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.page-header h1 { margin: 0; font-size: 20px; }
.user-area { display: flex; align-items: center; gap: 12px; color: #606266; }
.toolbar { display: flex; gap: 12px; margin-bottom: 20px; }
.load-error { margin-bottom: 16px; }
.groups-area { min-height: 180px; }
.group-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
.group-card { cursor: pointer; }
.group-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.group-head h2 { margin: 0; font-size: 16px; line-height: 1.4; word-break: break-word; }
.group-meta { margin-top: 12px; font-size: 13px; color: #909399; }
.result-name { margin: 0 0 12px; color: #606266; }
.invite-code {
  margin-bottom: 12px; padding: 12px 0; border-radius: 6px; background: #f5f7fa;
  font-family: Consolas, Monaco, monospace; font-size: 32px; font-weight: 700;
  letter-spacing: 6px; text-align: center; color: var(--el-color-primary); user-select: all;
}
</style>
