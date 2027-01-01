//应用根壳层挂载、布局切换与账号菜单测试
//二期新增应用级导航或账号菜单项时可补测

import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LocalPlanRepository, PLANS_STORAGE_KEY_PREFIX } from '@/repositories/local-plan-repository'
import { createAppRouter } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { useTodoStore } from '@/stores/todo'
import { clearSession, SESSION_STORAGE_KEY, writeSession } from '@/utils/session'
import { THEME_STORAGE_KEY } from '@/utils/theme'
import App from '../App.vue'

//验证壳层布局、主题切换与左下角账号退出
describe('App shell', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.removeAttribute('data-ui-theme')
    document.documentElement.style.colorScheme = ''
    setActivePinia(createPinia())
  })

  it('renders auth layout with top-right theme switcher and switches to dark theme', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/login')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })

    expect(wrapper.find('.app-sidebar').exists()).toBe(false)
    expect(wrapper.find('.app-shell').exists()).toBe(false)
    expect(wrapper.find('.auth-theme-bar .theme-switcher').exists()).toBe(true)
    expect(wrapper.find('.app-footer .site-links').exists()).toBe(true)
    expect(wrapper.find('.app-footer a[href="https://github.com/PhotstattTeam/photstatt_vue"]').exists()).toBe(true)

    const darkOption = wrapper
      .findAll('[role="radio"]')
      .find((node) => node.text().trim() === '深色')
    expect(darkOption).toBeDefined()

    await darkOption!.trigger('click')
    await nextTick()

    expect(document.documentElement.getAttribute('data-ui-theme')).toBe('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    wrapper.unmount()
  })

  it('renders bottom-left account menu with chevron and logs out on menu selection', async () => {
    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })

    expect(wrapper.find('.app-shell').exists()).toBe(true)
    expect(wrapper.find('.app-sidebar').exists()).toBe(true)
    expect(wrapper.find('.ui-hover-frame').exists()).toBe(true)
    expect(wrapper.find('.app-sidebar .theme-switcher').exists()).toBe(true)
    expect(wrapper.find('.auth-theme-bar').exists()).toBe(false)
    expect(wrapper.find('.app-footer .site-links').exists()).toBe(true)
    expect(wrapper.find('.app-nav').text()).not.toContain('退出登录')

    const trigger = wrapper.find('.account-trigger')
    expect(trigger.exists()).toBe(true)
    expect(trigger.text()).toContain('演示用户')
    expect(trigger.text()).not.toContain('管理员')
    expect(trigger.find('.account-trigger__chevron').exists()).toBe(true)

    const logoutItem = wrapper
      .findAll('[role="menuitem"]')
      .find((node) => node.text().trim() === '退出登录')
    expect(logoutItem).toBeDefined()

    await logoutItem!.trigger('click')
    await flushPromises()

    const authStore = useAuthStore()
    expect(authStore.isAuthenticated).toBe(false)
    expect(router.currentRoute.value.path).toBe('/login')
    expect(wrapper.find('.app-sidebar').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders sidebar navigation link to /insights and navigates into insights view with shared shell', async () => {
    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })

    const navLinks = wrapper.findAll('.app-nav__link')
    expect(navLinks.map((node) => node.text().trim())).toEqual(['个人计划', '数据统计'])

    const insightsLink = navLinks[1]!
    expect(insightsLink.attributes('href')).toBe('/insights')

    await router.push('/insights')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/insights')
    expect(wrapper.find('.app-sidebar').exists()).toBe(true)
    expect(wrapper.find('.app-footer .site-links').exists()).toBe(true)
    expect(wrapper.find('.app-footer a[href="/docs"]').exists()).toBe(true)
    expect(wrapper.find('.app-footer a[href="/navigation"]').exists()).toBe(true)
    expect(wrapper.find('.app-footer a[href="/friends"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('PHOTSTATT / PLAN INSIGHTS')
    wrapper.unmount()
  })

  it('removes the Phase 1 subtitle and lets the enlarged PHOTSTATT brand link redirect home', async () => {
    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/insights')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })
    await flushPromises()

    expect(wrapper.find('.app-sidebar').text()).not.toContain('PHASE 1 · 个人计划')

    const brandLink = wrapper.find('a.app-brand')
    expect(brandLink.exists()).toBe(true)
    expect(brandLink.attributes('href')).toBe('/')
    expect(brandLink.attributes('aria-label')).toBe('PHOTSTATT，返回主页')
    const brandLogo = brandLink.find('img.app-brand__logo')
    expect(brandLogo.exists()).toBe(true)
    expect(brandLogo.attributes('src')).toBeTruthy()
    expect(brandLink.find('.app-brand__title').text().trim()).toBe('PHOTSTATT')

    await brandLink.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/')
    expect(router.currentRoute.value.name).toBe('todo-home')

    //已在主页带查询参数时点击品牌标识，回到干净主页路径
    await router.push('/?from=test')
    await flushPromises()
    await brandLink.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/')

    //已在纯净主页且存在滚动偏移时点击品牌标识，滚动回到页面顶部
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(window, 'scrollY', { value: 240, configurable: true })
    await brandLink.trigger('click')
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
    scrollToSpy.mockRestore()

    wrapper.unmount()
  })

  it('uses standalone docs layout without double sidebars and skips transition screen inside docs', async () => {
    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/docs')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })
    await flushPromises()

    expect(wrapper.find('.app-sidebar').exists()).toBe(false)
    expect(wrapper.find('.auth-theme-bar').exists()).toBe(false)
    expect(wrapper.find('.docs-topbar').exists()).toBe(true)
    expect(wrapper.find('.docs-sidebar').exists()).toBe(true)
    expect(wrapper.find('.docs-empty-panel').exists()).toBe(true)

    await router.push('/docs/missing-sample')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/docs/missing-sample')
    expect(wrapper.find('.ui-transition-screen').exists()).toBe(false)
    expect(wrapper.find('.docs-not-found').exists()).toBe(true)
    wrapper.unmount()
  })

  it('displays admin badge in AccountMenu and unlocks admin docs for preset admin user', async () => {
    writeSession({ email: '575026356@qq.com', displayName: '系统管理员', systemRole: 'admin' })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })
    await flushPromises()

    expect(wrapper.find('.account-trigger').text()).toContain('系统管理员')
    expect(wrapper.find('.account-trigger').text()).toContain('管理员')

    await router.push('/docs')
    await flushPromises()

    expect(wrapper.find('.docs-topbar').text()).toContain('管理员')
    expect(wrapper.text()).toContain('如何正确添加文档')
    expect(wrapper.text()).toContain('仅管理员')
    wrapper.unmount()
  })

  it('synchronizes logout, account switch, and same-account plan changes from other tabs via storage events', async () => {
    const emailA = 'tab-a@photstatt.local'
    const emailB = 'tab-b@photstatt.local'
    const startAt = new Date(2026, 6, 15, 10, 0).getTime()
    const endAt = new Date(2026, 6, 15, 11, 0).getTime()

    const repoA = new LocalPlanRepository(emailA)
    const repoB = new LocalPlanRepository(emailB)
    await repoA.create({
      title: '账号 A 的初始计划',
      note: '',
      startAt,
      endAt,
      status: 'not_started',
    })
    await repoB.create({
      title: '账号 B 的专属计划',
      note: '',
      startAt,
      endAt,
      status: 'in_progress',
    })

    writeSession({ email: emailA, displayName: '用户 A' })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })
    await flushPromises()

    const authStore = useAuthStore()
    const todoStore = useTodoStore()
    expect(todoStore.plans.map((p) => p.title)).toEqual(['账号 A 的初始计划'])

    //模拟另一标签页给同账号 A 新增一条计划
    await repoA.create({
      title: '另一标签页新增的计划',
      note: '',
      startAt: startAt + 3_600_000,
      endAt: endAt + 3_600_000,
      status: 'not_started',
    })
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: `${PLANS_STORAGE_KEY_PREFIX}${emailA}`,
      }),
    )
    await flushPromises()
    expect(todoStore.plans.map((p) => p.title)).toEqual([
      '账号 A 的初始计划',
      '另一标签页新增的计划',
    ])

    //模拟另一标签页切换到账号 B
    writeSession({ email: emailB, displayName: '用户 B' })
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: SESSION_STORAGE_KEY,
      }),
    )
    await flushPromises()
    expect(authStore.currentEmail).toBe(emailB)
    expect(todoStore.plans.map((p) => p.title)).toEqual(['账号 B 的专属计划'])

    //模拟另一标签页退出登录：清空内存计划并跳转回 /login
    clearSession()
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: SESSION_STORAGE_KEY,
      }),
    )
    await flushPromises()
    expect(authStore.isAuthenticated).toBe(false)
    expect(todoStore.plans).toEqual([])
    expect(router.currentRoute.value.path).toBe('/login')

    //模拟另一标签页在当前停留在 /login 时完成登录：自动跳回首页
    writeSession({ email: emailA, displayName: '用户 A' })
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: SESSION_STORAGE_KEY,
      }),
    )
    await flushPromises()
    expect(authStore.isAuthenticated).toBe(true)
    expect(router.currentRoute.value.path).toBe('/')

    wrapper.unmount()
  })

  it('shows transition screen only when entering app from auth pages, not on internal route switches', async () => {
    vi.useFakeTimers()
    try {
      const pinia = createPinia()
      setActivePinia(pinia)
      const router = createAppRouter(createMemoryHistory())
      await router.push('/login')
      await router.isReady()

      const wrapper = mount(App, {
        global: {
          plugins: [pinia, router],
        },
      })
      await flushPromises()

      //从登录页进入主页应展示一次全屏转场遮罩
      writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
      useAuthStore().restoreSession()
      await router.push('/')
      await flushPromises()
      expect(wrapper.find('.ui-transition-screen').exists()).toBe(true)

      await vi.advanceTimersByTimeAsync(750)
      await flushPromises()
      expect(wrapper.find('.ui-transition-screen').exists()).toBe(false)

      //站内从主页切换到数据统计不应再弹出全屏转场遮罩
      await router.push('/insights')
      await flushPromises()
      expect(wrapper.find('.ui-transition-screen').exists()).toBe(false)

      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('uses light brand logo in light theme and keeps original dark logo in dark theme', async () => {
    writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    })
    await flushPromises()

    const lightRadio = wrapper
      .findAll('[role="radio"]')
      .find((node) => node.text().trim() === '浅色')
    const darkRadio = wrapper
      .findAll('[role="radio"]')
      .find((node) => node.text().trim() === '深色')
    expect(lightRadio).toBeDefined()
    expect(darkRadio).toBeDefined()

    await lightRadio!.trigger('click')
    await nextTick()
    expect(wrapper.find('img.app-brand__logo').attributes('src')).toContain(
      'photstatt-logo-light.jpeg',
    )

    await darkRadio!.trigger('click')
    await nextTick()
    expect(wrapper.find('img.app-brand__logo').attributes('src')).toContain('photstatt-logo.png')

    wrapper.unmount()
  })
})
