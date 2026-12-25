<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getGroup } from '@/api/groups.js'
import { createTask, updateTaskStatus } from '@/api/tasks.js'
import { copyText } from '@/utils/clipboard.js'
import { BOARD_COLUMNS, statusTagType } from '@/utils/format.js'
import { useAuthStore } from '@/stores/auth.js'
import TaskCard from '@/components/TaskCard.vue'
import TaskFormDialog from '@/components/TaskFormDialog.vue'
import DeliverableDialog from '@/components/DeliverableDialog.vue'
import SummaryPanel from '@/components/SummaryPanel.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const gid = computed(() => route.params.gid)
const group = ref(null)
const loading = ref(false)
const errorState = ref(null)
const activeTab = ref('board')
const createVisible = ref(false)
const creating = ref(false)
const deliverableVisible = ref(false)
const finishing = ref(false)
const finishTask = ref(null)
const busyTaskId = ref(null)
const isLeader = computed(() => group.value?.myRole === 'LEADER')
const actorRole = computed(() => group.value?.myRole ?? 'MEMBER')
const tasks = computed(() => group.value?.tasks ?? [])
const memberLine = computed(() => {
  const members = group.value?.members ?? []
  const leader = members.find((m) => m.role === 'LEADER')
  const others = members.filter((m) => m.role !== 'LEADER').map((m) => m.displayName)
  return [leader ? `组长：${leader.displayName}` : '', ...others].filter(Boolean).join(' · ')
})
const errorTitle = computed(() =>
  errorState.value?.status === 403 ? '无权限访问' : errorState.value?.status === 404 ? '小组不存在' : '加载失败'
)
const errorSubTitle = computed(() => {
  const state = errorState.value
  if (state?.status === 403) return '你不是该小组成员，无法查看该小组看板'
  if (state?.status === 404) return '小组可能不存在或链接有误'
  return state?.message || '请稍后重试'
})
function tasksOf(status) {
  return tasks.value.filter((task) => task.status === status)
}
function isAssigneeOf(task) {
  return task.assignee.id === auth.user?.id
}
function sortTasks(list) {
  return [...list].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate) || a.id - b.id)
}
async function loadGroup() {
  loading.value = true
  errorState.value = null
  try {
    group.value = await getGroup(gid.value)
  } catch (err) {
    group.value = null
    errorState.value = { status: err?.status || 0, message: err?.message || '加载失败' }
  } finally {
    loading.value = false
  }
}
function replaceTask(updated) {
  if (!group.value) return
  group.value.tasks = sortTasks(group.value.tasks.map((task) => (task.id === updated.id ? updated : task)))
}
async function copyInvite() {
  const ok = await copyText(group.value.inviteCode)
  if (ok) ElMessage.success('邀请码已复制')
  else ElMessage.error('复制失败，请手动选择邀请码复制')
}
async function submitCreate(payload) {
  if (creating.value || !group.value) return
  creating.value = true
  try {
    const task = await createTask({ groupId: group.value.id, ...payload })
    group.value.tasks = sortTasks([...group.value.tasks, task])
    createVisible.value = false
    ElMessage.success('任务已创建')
  } catch { /* 错误提示由 http.js 统一弹出 */ } finally {
    creating.value = false
  }
}
async function startTask(task) {
  if (busyTaskId.value) return
  busyTaskId.value = task.id
  try {
    replaceTask(await updateTaskStatus(task.id, { status: 'DOING' }))
    ElMessage.success('已开始处理')
  } catch { /* 409「当前状态不允许该操作」等由 http.js 统一弹出 */ } finally {
    busyTaskId.value = null
  }
}
function openFinish(task) {
  finishTask.value = task
  deliverableVisible.value = true
}
async function submitDeliverable(deliverable) {
  if (finishing.value || !finishTask.value) return
  finishing.value = true
  try {
    const updated = await updateTaskStatus(finishTask.value.id, { status: 'DONE', deliverable })
    replaceTask(updated)
    deliverableVisible.value = false
    ElMessage.success('任务已完成')
  } catch { /* 错误提示由 http.js 统一弹出 */ } finally {
    finishing.value = false
  }
}
async function reopenTask(task) {
  try {
    await ElMessageBox.confirm('打回后任务回到「进行中」，完成时间会清空，确定打回吗？', '确认打回', {
      confirmButtonText: '打回',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  if (busyTaskId.value) return
  busyTaskId.value = task.id
  try {
    replaceTask(await updateTaskStatus(task.id, { status: 'DOING' }))
    ElMessage.success('已打回，任务回到进行中')
  } catch { /* 错误提示由 http.js 统一弹出 */ } finally {
    busyTaskId.value = null
  }
}
watch(gid, () => {
  activeTab.value = 'board'
  loadGroup()
})
onMounted(loadGroup)
</script>

<template>
  <div class="board-page">
    <header class="board-header">
      <div class="header-top">
        <div class="title-group">
          <el-button link type="primary" @click="router.push('/groups')">← 返回</el-button>
          <h1>{{ group?.name || '小组看板' }}</h1>
        </div>
        <el-button v-if="group && isLeader" type="primary" @click="createVisible = true">新建任务</el-button>
      </div>
      <div v-if="group" class="header-meta">
        <span class="members">{{ memberLine }}</span>
        <span class="invite">
          邀请码：<code>{{ group.inviteCode }}</code>
          <el-button link type="primary" size="small" @click="copyInvite">复制</el-button>
        </span>
      </div>
    </header>
    <div v-if="loading" v-loading="true" class="state-box" />
    <el-result v-else-if="errorState" :icon="errorState.status === 404 ? 'error' : 'warning'" :title="errorTitle" :sub-title="errorSubTitle">
      <template #extra>
        <el-button type="primary" @click="router.push('/groups')">返回我的小组</el-button>
      </template>
    </el-result>
    <template v-else-if="group">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="看板" name="board">
          <el-empty v-if="tasks.length === 0" description="还没有任务，组长点击右上角「新建任务」开始分工" />
          <div v-else class="board-columns">
            <section v-for="col in BOARD_COLUMNS" :key="col.status" class="board-column">
              <header class="column-header">
                <h2>{{ col.title }}</h2>
                <el-tag :type="statusTagType(col.status)" round size="small">{{ tasksOf(col.status).length }}</el-tag>
              </header>
              <div class="column-body">
                <TaskCard
                  v-for="task in tasksOf(col.status)"
                  :key="task.id"
                  :task="task"
                  :actor-role="actorRole"
                  :is-assignee="isAssigneeOf(task)"
                  :busy="busyTaskId === task.id"
                  @start="startTask(task)"
                  @finish="openFinish(task)"
                  @reopen="reopenTask(task)"
                />
                <p v-if="tasksOf(col.status).length === 0" class="column-empty">暂无任务</p>
              </div>
            </section>
          </div>
        </el-tab-pane>
        <el-tab-pane v-if="isLeader" label="未交汇总" name="summary">
          <SummaryPanel v-if="activeTab === 'summary'" :group-id="group.id" :group-name="group.name" />
        </el-tab-pane>
      </el-tabs>
      <TaskFormDialog v-model="createVisible" :members="group.members" :loading="creating" @submit="submitCreate" />
      <DeliverableDialog v-model="deliverableVisible" :task="finishTask" :loading="finishing" @submit="submitDeliverable" />
    </template>
  </div>
</template>

<style scoped>
.board-page { max-width: 1200px; margin: 0 auto; padding: 24px 16px; }
.board-header { margin-bottom: 12px; }
.header-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.title-group { display: flex; align-items: center; gap: 12px; min-width: 0; }
.title-group h1 { margin: 0; font-size: 20px; word-break: break-word; }
.header-meta { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-top: 10px; font-size: 13px; color: #606266; }
.invite code { padding: 2px 8px; border-radius: 4px; background: #f5f7fa; font-family: Consolas, Monaco, monospace; font-weight: 700; letter-spacing: 2px; color: #303133; }
.state-box { min-height: 240px; }
.board-columns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; align-items: start; }
.board-column { padding: 12px; border-radius: 8px; background: #eef1f6; }
.column-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.column-header h2 { margin: 0; font-size: 14px; color: #303133; }
.board-column .task-card:last-child { margin-bottom: 0; }
.column-empty { margin: 0; padding: 16px 0; text-align: center; font-size: 13px; color: #a8abb2; }
@media (max-width: 820px) {
  .board-columns { grid-template-columns: 1fr; }
}
</style>
