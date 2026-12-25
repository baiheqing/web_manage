<script setup>
import { reactive, ref, watch } from 'vue'
import dayjs from 'dayjs'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  members: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'submit'])

const formRef = ref()
const form = reactive({ title: '', assigneeId: null, dueDate: null })

const rules = {
  title: [
    { required: true, whitespace: true, message: '请输入任务标题', trigger: 'blur' },
    { max: 60, message: '标题最多 60 个字', trigger: 'blur' },
  ],
  assigneeId: [
    {
      validator: (_rule, value, callback) => (value ? callback() : callback(new Error('请选择负责人'))),
      trigger: 'change',
    },
  ],
  dueDate: [
    {
      validator: (_rule, value, callback) => (value ? callback() : callback(new Error('请选择截止时间'))),
      trigger: 'change',
    },
  ],
}

// 日期选择器默认时间 23:59:59（本地）；提交时转 UTC ISO（§3.5）
const defaultTime = new Date(2000, 0, 1, 23, 59, 59)

function defaultDueDate() {
  return dayjs().add(1, 'day').hour(23).minute(59).second(59).millisecond(0).toDate()
}

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    form.title = ''
    form.assigneeId = null
    form.dueDate = defaultDueDate()
    formRef.value?.clearValidate()
  }
)

async function submit() {
  if (props.loading || !formRef.value) return
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  emit('submit', {
    title: form.title.trim(),
    assigneeId: form.assigneeId,
    dueDate: dayjs(form.dueDate).toISOString(),
  })
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="新建任务"
    width="460px"
    :close-on-click-modal="false"
    @update:model-value="(val) => emit('update:modelValue', val)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent="submit">
      <el-form-item label="任务标题" prop="title">
        <el-input
          v-model="form.title"
          maxlength="60"
          show-word-limit
          placeholder="例如：需求规格说明书"
          :disabled="loading"
        />
      </el-form-item>
      <el-form-item label="负责人" prop="assigneeId">
        <el-select v-model="form.assigneeId" placeholder="选择本组成员" style="width: 100%" :disabled="loading">
          <el-option v-for="member in members" :key="member.id" :label="member.displayName" :value="member.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="截止时间" prop="dueDate">
        <el-date-picker
          v-model="form.dueDate"
          type="datetime"
          placeholder="选择截止时间"
          format="YYYY-MM-DD HH:mm"
          :default-time="defaultTime"
          style="width: 100%"
          :disabled="loading"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="loading" @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="loading" :disabled="loading" @click="submit">创建任务</el-button>
    </template>
  </el-dialog>
</template>
