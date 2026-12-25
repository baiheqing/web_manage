import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue'),
    meta: { public: true, title: '登录' },
  },
  {
    path: '/groups',
    name: 'Groups',
    component: () => import('@/views/GroupsView.vue'),
    meta: { requiresAuth: true, title: '我的小组' },
  },
  {
    path: '/groups/:gid',
    name: 'Board',
    component: () => import('@/views/BoardView.vue'),
    meta: { requiresAuth: true, title: '小组看板' },
  },
  // 其他路径统一重定向 /groups（§6.1）
  { path: '/:pathMatch(.*)*', redirect: '/groups' },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 },
})

// 守卫（§6.1）：无 token 访问受保护路由 → /login?redirect=<path>；已登录访问 /login → /groups
router.beforeEach((to) => {
  const auth = useAuthStore()

  if (to.path === '/login') {
    return auth.isLoggedIn ? { path: '/groups' } : true
  }

  if (to.meta.requiresAuth && !auth.isLoggedIn) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }

  return true
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · 课业看板` : '课业看板 · ClassBoard'
})

export default router
