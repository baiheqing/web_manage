<script setup>
import { reactive, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  task: { type: Object, default: null },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'submit'])

const formRef = ref()
const form = reactive({ deliverable: '' })

function validateDeliverable(_rule, value, callback) {
  const text = (value ?? '').trim()
  if (!text) return callback(new Error('请填写交付说明'))
  if (text.length > 500) return callback(new Error('交付说明最多 500 字'))
  return callback()
}

const rules = {
  deliverable: [{ validator: validateDeliverable, trigger: 'blur' }],
}

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    form.deliverable = ''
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
  emit('submit', form.deliverable.trim())
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="标记完成"
    width="460px"
    :close-on-click-modal="false"
    @update:model-value="(val) => emit('update:modelValue', val)"
  >
    <p v-if="task" class="deliverable-task">任务：{{ task.title }}（负责人：{{ task.assignee.displayName }}）</p>
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent="submit">
      <el-form-item label="交付说明" prop="deliverable">
        <el-input
          v-model="form.deliverable"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          placeholder="请填写交付说明，例如：初稿已发群文件：开题汇报_第3组.pptx"
          :disabled="loading"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="loading" @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="loading" :disabled="loading" @click="submit">提交完成</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.deliverable-task {
  margin: 0 0 12px;
  font-size: 13px;
  color: #606266;
}
</style>
