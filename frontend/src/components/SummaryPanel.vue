<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { getGroupSummary } from '@/api/groups.js'
import { copyText } from '@/utils/clipboard.js'
import { formatDueDate } from '@/utils/format.js'
import { buildReminderText, groupUndoneTasks } from '@/utils/reminder.js'

const props = defineProps({
  groupId: { type: [Number, String], required: true },
  groupName: { type: String, default: '' },
})

const summary = ref(null)
const loading = ref(false)
const errorMessage = ref('')
const reminderText = ref('')
const copying = ref(false)

const groups = computed(() => groupUndoneTasks(summary.value?.undone ?? []))
const countCards = computed(() => {
  const counts = summary.value?.counts ?? {}
  return [
    { key: 'total', label: '总任务', value: counts.total ?? 0 },
    { key: 'TODO', label: '待开始', value: counts.TODO ?? 0 },
    { key: 'DOING', label: '进行中', value: counts.DOING ?? 0 },
    { key: 'DONE', label: '已完成', value: counts.DONE ?? 0 },
    { key: 'overdue', label: '已逾期', value: counts.overdue ?? 0, tone: 'danger' },
    { key: 'dueSoon', label: '24h 内到期', value: counts.dueSoon ?? 0, tone: 'warning' },
  ]
})
const sections = computed(() => [
  { key: 'overdue', title: '已逾期', empty: '暂无逾期任务', rows: groups.value.overdue },
  { key: 'dueSoon', title: '24 小时内到期', empty: '暂无 24 小时内到期任务', rows: groups.value.dueSoon },
  { key: 'doing', title: '进行中', empty: '暂无进行中任务', rows: groups.value.doing },
])

async function loadSummary() {
  loading.value = true
  errorMessage.value = ''
  try {
    summary.value = await getGroupSummary(props.groupId)
    reminderText.value = ''
  } catch (err) {
    summary.value = null
    errorMessage.value = err?.message || '加载未交汇总失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function generateReminder() {
  if (!summary.value) return
  reminderText.value = buildReminderText({ groupName: props.groupName, undone: summary.value.undone })
}

async function copyReminder() {
  if (!reminderText.value || copying.value) return
  copying.value = true
  try {
    const ok = await copyText(reminderText.value)
    if (ok) ElMessage.success('催办文案已复制')
    else ElMessage.error('复制失败，请手动选择文案复制')
  } finally {
    copying.value = false
  }
}

onMounted(loadSummary)
</script>

<template>
  <div class="summary-panel">
    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" show-icon class="summary-alert">
      <el-button size="small" @click="loadSummary">重新加载</el-button>
    </el-alert>
    <div v-else v-loading="loading" class="summary-body">
      <template v-if="summary">
        <div class="count-grid">
          <div v-for="card in countCards" :key="card.key" class="count-card" :class="card.tone ? `is-${card.tone}` : ''">
            <div class="count-value">{{ card.value }}</div>
            <div class="count-label">{{ card.label }}</div>
          </div>
        </div>
        <section v-for="section in sections" :key="section.key" class="undone-section">
          <h3>{{ section.title }}（{{ section.rows.length }}）</h3>
          <el-table :data="section.rows" size="small" :empty-text="section.empty" style="width: 100%">
            <el-table-column label="任务" prop="title" min-width="180" />
            <el-table-column label="负责人" min-width="110">
              <template #default="{ row }">{{ row.assignee.displayName }}</template>
            </el-table-column>
            <el-table-column label="截止日" min-width="120">
              <template #default="{ row }">{{ formatDueDate(row.dueDate) }}</template>
            </el-table-column>
            <el-table-column label="逾期天数" width="110">
              <template #default="{ row }">{{ row.isOverdue ? `${row.overdueDays} 天` : '-' }}</template>
            </el-table-column>
          </el-table>
        </section>
        <div class="reminder-area">
          <el-button type="primary" @click="generateReminder">生成催办文案</el-button>
          <div v-if="reminderText" class="reminder-result">
            <el-input v-model="reminderText" type="textarea" :rows="6" readonly class="reminder-text" />
            <el-button :loading="copying" :disabled="copying" @click="copyReminder">复制</el-button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.summary-alert { margin-bottom: 16px; }
.summary-body { min-height: 200px; }
.count-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.count-card { padding: 12px 8px; border-radius: 8px; background: #f5f7fa; text-align: center; }
.count-value { font-size: 22px; font-weight: 700; color: #303133; line-height: 1.3; }
.count-label { margin-top: 2px; font-size: 12px; color: #909399; }
.count-card.is-danger .count-value { color: var(--el-color-danger); }
.count-card.is-warning .count-value { color: var(--el-color-warning); }
.undone-section { margin-bottom: 16px; }
.undone-section h3 { margin: 0 0 8px; font-size: 14px; color: #303133; }
.reminder-area { margin-top: 4px; }
.reminder-result { margin-top: 12px; }
.reminder-text { margin-bottom: 10px; }
@media (max-width: 820px) {
  .count-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
