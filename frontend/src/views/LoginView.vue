<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { login, register } from '@/api/auth.js'
import { useAuthStore } from '@/stores/auth.js'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const activeTab = ref('login')
const submitting = ref(false)
const loginFormRef = ref()
const registerFormRef = ref()

const loginForm = reactive({ username: '', password: '' })
const registerForm = reactive({ username: '', displayName: '', password: '', confirmPassword: '' })

const loginRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

function validatePassword(_rule, value, callback) {
  if (!value) return callback(new Error('请输入密码'))
  if (value.length < 8 || value.length > 72 || !/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return callback(new Error('密码至少 8 位，且同时包含字母和数字'))
  }
  return callback()
}

function validateConfirm(_rule, value, callback) {
  if (!value) return callback(new Error('请再次输入密码'))
  if (value !== registerForm.password) return callback(new Error('两次输入的密码不一致'))
  return callback()
}

const registerRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { pattern: /^[A-Za-z0-9_]{3,20}$/, message: '用户名需为 3-20 位字母、数字或下划线', trigger: 'blur' },
  ],
  displayName: [
    { required: true, whitespace: true, message: '请输入显示名', trigger: 'blur' },
    { max: 20, message: '显示名最多 20 个字', trigger: 'blur' },
  ],
  password: [{ validator: validatePassword, trigger: 'blur' }],
  confirmPassword: [{ validator: validateConfirm, trigger: 'blur' }],
}

// 只允许站内相对路径，避免开放重定向；不回到 /login 自身（防止循环）
function safeRedirect(raw) {
  const target = typeof raw === 'string' ? raw : ''
  const safe = target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/login')
  return safe ? target : '/groups'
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

async function submitLogin() {
  if (submitting.value || !(await validateForm(loginFormRef))) return
  submitting.value = true
  try {
    const data = await login({ username: loginForm.username.trim(), password: loginForm.password })
    auth.setAuth(data.token, data.user)
    ElMessage.success('登录成功')
    await router.replace(safeRedirect(route.query.redirect))
  } catch {
    // 错误提示由 http.js 拦截器统一弹出（ElMessage.error），此处不重复提示
  } finally {
    submitting.value = false
  }
}

async function submitRegister() {
  if (submitting.value || !(await validateForm(registerFormRef))) return
  submitting.value = true
  try {
    const data = await register({
      username: registerForm.username,
      displayName: registerForm.displayName.trim(),
      password: registerForm.password,
    })
    // 注册接口 201 直接返回 token：注册即自动登录
    auth.setAuth(data.token, data.user)
    ElMessage.success('注册成功，已自动登录')
    await router.replace(safeRedirect(route.query.redirect))
  } catch {
    // 错误提示由 http.js 拦截器统一弹出（ElMessage.error），此处不重复提示
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <el-card class="login-card" shadow="always">
      <header class="brand">
        <h1>课业看板</h1>
        <p>ClassBoard · 课程小组作业提交看板</p>
      </header>

      <el-tabs v-model="activeTab" stretch>
        <el-tab-pane label="登录" name="login">
          <el-form ref="loginFormRef" :model="loginForm" :rules="loginRules" label-position="top" @submit.prevent="submitLogin">
            <el-form-item label="用户名" prop="username">
              <el-input v-model="loginForm.username" placeholder="请输入用户名" autocomplete="username" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="密码" prop="password">
              <el-input
                v-model="loginForm.password"
                type="password"
                show-password
                placeholder="请输入密码"
                autocomplete="current-password"
                :disabled="submitting"
              />
            </el-form-item>
            <el-button type="primary" class="submit-btn" native-type="submit" :loading="submitting" :disabled="submitting">
              登录
            </el-button>
          </el-form>
        </el-tab-pane>

        <el-tab-pane label="注册" name="register">
          <el-form ref="registerFormRef" :model="registerForm" :rules="registerRules" label-position="top" @submit.prevent="submitRegister">
            <el-form-item label="用户名" prop="username">
              <el-input v-model="registerForm.username" placeholder="3-20 位字母、数字或下划线" autocomplete="username" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="显示名" prop="displayName">
              <el-input v-model="registerForm.displayName" placeholder="同学或同事看到的名字" autocomplete="name" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="密码" prop="password">
              <el-input
                v-model="registerForm.password"
                type="password"
                show-password
                placeholder="至少 8 位，同时包含字母和数字"
                autocomplete="new-password"
                :disabled="submitting"
              />
            </el-form-item>
            <el-form-item label="确认密码" prop="confirmPassword">
              <el-input
                v-model="registerForm.confirmPassword"
                type="password"
                show-password
                placeholder="请再次输入密码"
                autocomplete="new-password"
                :disabled="submitting"
              />
            </el-form-item>
            <el-button type="primary" class="submit-btn" native-type="submit" :loading="submitting" :disabled="submitting">
              注册并登录
            </el-button>
          </el-form>
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  background-color: #f5f7fa;
}

.login-card {
  width: 400px;
  max-width: 100%;
  border-top: 3px solid var(--el-color-primary);
}

.brand {
  text-align: center;
  margin-bottom: 8px;
}

.brand h1 {
  margin: 0 0 4px;
  font-size: 22px;
  color: #303133;
}

.brand p {
  margin: 0;
  font-size: 13px;
  color: #909399;
}

.submit-btn {
  width: 100%;
  margin-top: 4px;
}
</style>
