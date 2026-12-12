//应用根壳层挂载、布局切换与账号菜单测试
//二期新增应用级导航或账号菜单项时可补测

import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'

import { createAppRouter } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { writeSession } from '@/utils/session'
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
})
