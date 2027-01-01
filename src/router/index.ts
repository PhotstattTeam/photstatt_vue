//前端路由表、登录守卫与角色权限拦截
//二期保持守卫结构，后端接口同步校验权限。

import {
  createRouter,
  createWebHistory,
  type RouteLocationNormalizedGeneric,
  type RouteLocationRaw,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
} from 'vue-router'

import { useAuthStore } from '@/stores/auth'
import { isSystemRole, type SystemRole } from '@/types/Account'
import '@/types/router'
import { resolveSafeRedirect } from './redirect'

export const HOME_ROUTE_NAME = 'todo-home' as const

export interface RouteAccessSubject {
  readonly isAuthenticated: boolean
  hasRole(roles: readonly SystemRole[]): boolean
}

//统一计算路由访问权限重定向目标；有权限时返回 null
export function resolveAccessRedirect(
  to: Pick<RouteLocationNormalizedGeneric, 'fullPath' | 'meta'> & {
    query?: RouteLocationNormalizedGeneric['query']
  },
  auth: RouteAccessSubject,
): RouteLocationRaw | null {
  const isPublic = to.meta.public === true

  if (!isPublic && !auth.isAuthenticated) {
    return {
      path: '/login',
      query: { redirect: resolveSafeRedirect(to.fullPath) },
    }
  }

  if (isPublic && auth.isAuthenticated) {
    return resolveSafeRedirect(to.query?.redirect)
  }

  const rawRoles = to.meta.roles
  if (Array.isArray(rawRoles) && rawRoles.length > 0) {
    const requiredRoles: SystemRole[] = rawRoles.filter(isSystemRole)
    if (requiredRoles.length === 0 || !auth.hasRole(requiredRoles)) {
      return '/403'
    }
  }

  return null
}

//注册一期页面路由、403 页与兜底重定向
export const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: {
      public: true,
      layout: 'auth',
      title: '登录',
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
      title: '注册',
      transitionTitle: 'REGISTER',
      transitionDescription: '创建本地演示账号并自动登录。',
    },
  },
  {
    path: '/',
    name: HOME_ROUTE_NAME,
    component: () => import('@/views/TodoHomeView.vue'),
    meta: {
      public: false,
      layout: 'app',
      title: '个人计划',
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
      title: '数据统计',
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
      title: '帮助文档',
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
      title: '帮助文档',
      transitionGroup: 'docs',
      transitionTitle: 'DOCS',
      transitionDescription: '查阅 Photstatt 常用功能的操作步骤与使用说明。',
    },
  },
  {
    path: '/navigation',
    name: 'navigation',
    component: () => import('@/views/NavigationView.vue'),
    meta: {
      public: false,
      layout: 'app',
      title: '导航页面',
      transitionTitle: 'NAVIGATION',
      transitionDescription: '快速访问站内功能模块与常用外部链接。',
    },
  },
  {
    path: '/friends',
    name: 'friends',
    component: () => import('@/views/FriendsView.vue'),
    meta: {
      public: false,
      layout: 'app',
      title: '友情链接',
      transitionTitle: 'FRIENDS',
      transitionDescription: '浏览推荐友站、关联项目与技术生态资源。',
    },
  },
  {
    path: '/403',
    name: 'forbidden',
    component: () => import('@/views/ForbiddenView.vue'),
    meta: {
      public: false,
      layout: 'app',
      title: '无访问权限',
      transitionTitle: '403',
      transitionDescription: '当前账号无权访问目标页面。',
    },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    redirect: '/',
  },
]
//按页懒加载，确保 date-picker 与 markdown 依赖仅在进入对应页面时加载

//路由工厂：支持测试注入内存历史与扩展路由
export function createAppRouter(
  history?: RouterHistory,
  extraRoutes: readonly RouteRecordRaw[] = [],
): Router {
  const mergedRoutes =
    extraRoutes.length > 0
      ? [...routes.slice(0, -1), ...extraRoutes, routes[routes.length - 1]!]
      : routes
  //额外测试路由插在 not-found 兜底规则之前，避免被通配符吞掉

  const router = createRouter({
    history: history ?? createWebHistory(import.meta.env.BASE_URL),
    routes: mergedRoutes,
    scrollBehavior(to, from, savedPosition) {
      if (savedPosition) return savedPosition
      if ((to.path === from.path && to.hash) || (to.hash && to.meta.transitionGroup === 'docs')) {
        return false
      }
      return { top: 0 }
    },
  })

  //前置守卫：依次校验登录态与路由角色要求
  router.beforeEach((to) => {
    const auth = useAuthStore()
    return resolveAccessRedirect(to, auth) ?? true
  })
  //守卫只读本地 AuthStore 状态，不发起任何网络请求

  //后置守卫：按当前路由 meta.title 动态同步浏览器标签页标题
  router.afterEach((to) => {
    if (typeof document === 'undefined') return
    document.title = to.meta.title ? `${to.meta.title} · Photstatt` : 'Photstatt'
  })

  return router
}

//导出默认浏览器历史路由实例
const router = createAppRouter()

export default router
