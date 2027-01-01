//路由守卫与站内安全跳转单元测试
//二期接真实登录态后保留本组用例并同步断言

import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/stores/auth'
import { writeSession } from '@/utils/session'
import { createAppRouter } from '../index'
import { resolveSafeRedirect, withRedirectQuery } from '../redirect'

//构造独立内存路由实例供每条用例使用
function createTestRouter() {
  return createAppRouter(createMemoryHistory())
}

//验证站内安全跳转解析与开放重定向拦截
describe('resolveSafeRedirect', () => {
  it('accepts safe internal paths with query or hash', () => {
    expect(resolveSafeRedirect('/')).toBe('/')
    expect(resolveSafeRedirect('/?tab=today')).toBe('/?tab=today')
    expect(resolveSafeRedirect('/#list')).toBe('/#list')
    expect(resolveSafeRedirect(['/?filter=pending', '/ignored'])).toBe('/?filter=pending')
  })

  it('rejects external URLs, protocol-relative URLs and auth loops', () => {
    expect(resolveSafeRedirect('https://evil.example.com')).toBe('/')
    expect(resolveSafeRedirect('//evil.example.com/phish')).toBe('/')
    expect(resolveSafeRedirect('/\\evil.example.com/phish')).toBe('/')
    expect(resolveSafeRedirect('/login/')).toBe('/')
    expect(resolveSafeRedirect('/LOGIN?tab=1')).toBe('/')
    expect(resolveSafeRedirect('/REGISTER/')).toBe('/')
    expect(resolveSafeRedirect('javascript:alert(1)')).toBe('/')
    expect(resolveSafeRedirect('/login')).toBe('/')
    expect(resolveSafeRedirect('/login?redirect=/')).toBe('/')
    expect(resolveSafeRedirect('/register')).toBe('/')
    expect(resolveSafeRedirect('/register#form')).toBe('/')
    expect(resolveSafeRedirect('/403')).toBe('/')
    expect(resolveSafeRedirect('/403?from=guard')).toBe('/')
  })

  it('falls back to root for missing or non-string input', () => {
    expect(resolveSafeRedirect(undefined)).toBe('/')
    expect(resolveSafeRedirect(null)).toBe('/')
    expect(resolveSafeRedirect('   ')).toBe('/')
  })

  it('sanitizes redirect queries in withRedirectQuery and supports array query values', () => {
    expect(withRedirectQuery('/register', '/insights?tab=1')).toEqual({
      path: '/register',
      query: { redirect: '/insights?tab=1' },
    })
    expect(withRedirectQuery('/register', ['/docs', '/ignored'])).toEqual({
      path: '/register',
      query: { redirect: '/docs' },
    })
    expect(withRedirectQuery('/register', 'https://evil.example.com')).toEqual({
      path: '/register',
    })
    expect(withRedirectQuery('/register', '/')).toEqual({
      path: '/register',
    })
  })
})

//验证路由守卫拦截、兜底跳转、登出回防与零请求约束
describe('router auth guard', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('redirects unauthenticated visit to / toward /login?redirect=/', async () => {
    const router = createTestRouter()

    await router.push('/')
    await router.isReady()

    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/')
  })

  it('protects /insights behind auth guard and allows authenticated navigation', async () => {
    const guestRouter = createTestRouter()

    await guestRouter.push('/insights')
    await guestRouter.isReady()

    expect(guestRouter.currentRoute.value.path).toBe('/login')
    expect(guestRouter.currentRoute.value.query.redirect).toBe('/insights')

    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    setActivePinia(createPinia())
    const authedRouter = createTestRouter()

    await authedRouter.push('/insights')
    await authedRouter.isReady()

    expect(authedRouter.currentRoute.value.path).toBe('/insights')
    expect(authedRouter.currentRoute.value.name).toBe('insights')
    expect(authedRouter.currentRoute.value.meta.layout).toBe('app')
    expect(authedRouter.currentRoute.value.meta.transitionTitle).toBe('INSIGHTS')
  })

  it('protects /docs and /docs/:slug behind auth guard and applies docs layout', async () => {
    const guestRouter = createTestRouter()

    await guestRouter.push('/docs/personal-plan-quickstart')
    await guestRouter.isReady()

    expect(guestRouter.currentRoute.value.path).toBe('/login')
    expect(guestRouter.currentRoute.value.query.redirect).toBe('/docs/personal-plan-quickstart')

    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    setActivePinia(createPinia())
    const authedRouter = createTestRouter()

    await authedRouter.push('/docs')
    await authedRouter.isReady()

    expect(authedRouter.currentRoute.value.path).toBe('/docs')
    expect(authedRouter.currentRoute.value.name).toBe('docs')
    expect(authedRouter.currentRoute.value.meta.layout).toBe('docs')
    expect(authedRouter.currentRoute.value.meta.transitionGroup).toBe('docs')

    await authedRouter.push('/docs/personal-plan-quickstart')
    expect(authedRouter.currentRoute.value.name).toBe('docs-detail')
    expect(authedRouter.currentRoute.value.meta.layout).toBe('docs')
    expect(authedRouter.currentRoute.value.meta.transitionGroup).toBe('docs')
  })

  it('protects /navigation behind auth guard and uses app layout', async () => {
    const guestRouter = createTestRouter()

    await guestRouter.push('/navigation')
    await guestRouter.isReady()

    expect(guestRouter.currentRoute.value.path).toBe('/login')
    expect(guestRouter.currentRoute.value.query.redirect).toBe('/navigation')

    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    setActivePinia(createPinia())
    const authedRouter = createTestRouter()

    await authedRouter.push('/navigation')
    await authedRouter.isReady()

    expect(authedRouter.currentRoute.value.path).toBe('/navigation')
    expect(authedRouter.currentRoute.value.name).toBe('navigation')
    expect(authedRouter.currentRoute.value.meta.layout).toBe('app')
    expect(authedRouter.currentRoute.value.meta.transitionTitle).toBe('NAVIGATION')
  })

  it('protects /friends behind auth guard and uses app layout', async () => {
    const guestRouter = createTestRouter()

    await guestRouter.push('/friends')
    await guestRouter.isReady()

    expect(guestRouter.currentRoute.value.path).toBe('/login')
    expect(guestRouter.currentRoute.value.query.redirect).toBe('/friends')

    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    setActivePinia(createPinia())
    const authedRouter = createTestRouter()

    await authedRouter.push('/friends')
    await authedRouter.isReady()

    expect(authedRouter.currentRoute.value.path).toBe('/friends')
    expect(authedRouter.currentRoute.value.name).toBe('friends')
    expect(authedRouter.currentRoute.value.meta.layout).toBe('app')
    expect(authedRouter.currentRoute.value.meta.transitionTitle).toBe('FRIENDS')
  })

  it('allows unauthenticated access to /login and /register', async () => {
    const router = createTestRouter()

    await router.push('/login')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/login')

    await router.push('/register')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/register')
  })

  it('routes unknown paths through / to /login when unauthenticated', async () => {
    const router = createTestRouter()

    await router.push('/unknown/page')
    await router.isReady()

    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/')
  })

  it('redirects authenticated visits on /login and /register back to /', async () => {
    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    const router = createTestRouter()

    await router.push('/login')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/')

    await router.push('/register')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('blocks returning to / after logout without issuing any network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    const router = createTestRouter()

    await router.push('/')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/')

    const auth = useAuthStore()
    auth.logout()
    await router.replace('/login')
    expect(router.currentRoute.value.path).toBe('/login')

    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('redirects non-admin users to /403 and allows admin on role-protected routes', async () => {
    const adminOnlyRoutes = [
      {
        path: '/admin-check',
        name: 'admin-check',
        component: { template: '<div>admin</div>' },
        meta: {
          public: false,
          roles: ['admin'] as const,
          layout: 'app' as const,
        },
      },
    ]

    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户', systemRole: 'user' })
    setActivePinia(createPinia())
    const userRouter = createAppRouter(createMemoryHistory(), adminOnlyRoutes)

    await userRouter.push('/admin-check')
    await userRouter.isReady()
    expect(userRouter.currentRoute.value.path).toBe('/403')
    expect(userRouter.currentRoute.value.name).toBe('forbidden')

    writeSession({ email: '575026356@qq.com', displayName: '系统管理员', systemRole: 'admin' })
    setActivePinia(createPinia())
    const adminRouter = createAppRouter(createMemoryHistory(), adminOnlyRoutes)

    await adminRouter.push('/admin-check')
    await adminRouter.isReady()
    expect(adminRouter.currentRoute.value.path).toBe('/admin-check')
  })

  it('fails closed on invalid meta.roles and preserves safe redirect query for authenticated visits on /login', async () => {
    const invalidRoleRoutes = [
      {
        path: '/bad-role',
        name: 'bad-role',
        component: { template: '<div>bad</div>' },
        meta: {
          public: false,
          roles: ['superadmin'] as unknown as ('admin' | 'user')[],
          layout: 'app' as const,
        },
      },
    ]

    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户', systemRole: 'user' })
    setActivePinia(createPinia())
    const router = createAppRouter(createMemoryHistory(), invalidRoleRoutes)

    await router.push('/bad-role')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/403')

    await router.push('/login?redirect=/insights')
    expect(router.currentRoute.value.path).toBe('/insights')
  })
})
