//一期前端路由表与本地会话守卫
//二期保持守卫结构，仅由 AuthStore 切换真实鉴权

import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
} from 'vue-router'

import { useAuthStore } from '@/stores/auth'
import { resolveSafeRedirect } from './redirect'

//注册一期页面路由与兜底重定向
export const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: {
      public: true,
      layout: 'auth',
      transitionTitle: 'SIGN IN',
      transitionDescription: '使用本地账号登录，管理你的个人计划。',
    },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: {
      public: true,
      layout: 'auth',
      transitionTitle: 'REGISTER',
      transitionDescription: '创建本地演示账号并自动登录。',
    },
  },
  {
    path: '/',
    name: 'todo-home',
    component: () => import('@/views/TodoHomeView.vue'),
    meta: {
      public: false,
      layout: 'app',
      transitionTitle: 'TODO',
      transitionDescription: '管理你的个人计划与日程安排。',
    },
  },
  {
    path: '/insights',
    name: 'insights',
    component: () => import('@/views/InsightsView.vue'),
    meta: {
      public: false,
      layout: 'app',
      transitionTitle: 'INSIGHTS',
      transitionDescription: '查看个人计划的完成进度、状态分布与时间统计。',
    },
  },
  {
    path: '/docs',
    name: 'docs',
    component: () => import('@/views/docs.vue'),
    meta: {
      public: false,
      layout: 'docs',
      transitionGroup: 'docs',
      transitionTitle: 'DOCS',
      transitionDescription: '查阅 Photstatt 常用功能的操作步骤与使用说明。',
    },
  },
  {
    path: '/docs/:slug',
    name: 'docs-detail',
    component: () => import('@/views/docs.vue'),
    meta: {
      public: false,
      layout: 'docs',
      transitionGroup: 'docs',
      transitionTitle: 'DOCS',
      transitionDescription: '查阅 Photstatt 常用功能的操作步骤与使用说明。',
    },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    redirect: '/',
  },
]
//按页懒加载，确保 date-picker 依赖只在进入 Todo 首页时加载

//路由工厂：支持测试注入内存历史记录
export function createAppRouter(history?: RouterHistory): Router {
  const router = createRouter({
    history: history ?? createWebHistory(import.meta.env.BASE_URL),
    routes,
  })

  //前置守卫：按 meta.public 与登录态分流
  router.beforeEach((to) => {
    const auth = useAuthStore()
    const isPublic = to.meta.public === true

    if (!isPublic && !auth.isAuthenticated) {
      return {
        path: '/login',
        query: { redirect: resolveSafeRedirect(to.fullPath) },
      }
    }

    if (isPublic && auth.isAuthenticated) {
      return '/'
    }

    return true
  })
  //守卫只读本地 AuthStore 状态，不发起任何网络请求

  return router
}

//导出默认浏览器历史路由实例
const router = createAppRouter()

export default router
