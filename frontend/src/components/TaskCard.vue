<script setup>
import { computed } from 'vue'
import {
  formatDeliverable,
  formatDueDate,
  formatOverdueText,
  getTaskActions,
  isDoneStatus,
} from '@/utils/format.js'

const props = defineProps({
  task: { type: Object, required: true },
  actorRole: { type: String, default: 'MEMBER' },
  isAssignee: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
})

const emit = defineEmits(['start', 'finish', 'reopen'])

const actions = computed(() =>
  getTaskActions({
    status: props.task.status,
    actorRole: props.actorRole,
    isAssignee: props.isAssignee,
  })
)
const overdueText = computed(() => formatOverdueText(props.task))
const deliverableText = computed(() => formatDeliverable(props.task.deliverable, 40))
const showDeliverable = computed(() => isDoneStatus(props.task.status) && Boolean(props.task.deliverable))
</script>

<template>
  <el-card shadow="never" class="task-card" :body-style="{ padding: '12px' }">
    <h3 class="task-title">{{ task.title }}</h3>
    <div class="task-row">
      <span class="label">负责人</span>
      <span>{{ task.assignee.displayName }}</span>
    </div>
    <div class="task-row">
      <span class="label">截止</span>
      <span>{{ formatDueDate(task.dueDate) }}</span>
      <el-tag v-if="task.isOverdue" type="danger" size="small" class="overdue-tag">{{ overdueText }}</el-tag>
    </div>
    <div v-if="showDeliverable" class="deliverable" :title="task.deliverable">
      交付说明：{{ deliverableText }}
    </div>
    <div v-if="actions.canStart || actions.canFinish || actions.canReopen" class="task-actions">
      <el-button
        v-if="actions.canStart"
        type="primary"
        size="small"
        :loading="busy"
        :disabled="busy"
        @click="emit('start')"
      >
        开始处理
      </el-button>
      <el-button
        v-if="actions.canFinish"
        type="primary"
        size="small"
        :loading="busy"
        :disabled="busy"
        @click="emit('finish')"
      >
        标记完成
      </el-button>
      <el-button
        v-if="actions.canReopen"
        type="warning"
        size="small"
        plain
        :loading="busy"
        :disabled="busy"
        @click="emit('reopen')"
      >
        打回
      </el-button>
    </div>
  </el-card>
</template>

<style scoped>
.task-card {
  margin-bottom: 10px;
  border-radius: 6px;
}
.task-title {
  margin: 0 0 8px;
  font-size: 14px;
  line-height: 1.5;
  color: #303133;
  word-break: break-word;
}
.task-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 12px;
  color: #606266;
}
.task-row .label {
  flex-shrink: 0;
  color: #909399;
}
.overdue-tag {
  margin-left: 4px;
}
.deliverable {
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 4px;
  background: #f5f7fa;
  font-size: 12px;
  line-height: 1.5;
  color: #606266;
  word-break: break-word;
}
.task-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
</style>
