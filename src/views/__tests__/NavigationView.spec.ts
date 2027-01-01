//导航页面分类展示、筛选检索与角色隔离测试
//二期切换后端数据源仍保留本组交互断言。

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { UiConfigProvider, UiMessageProvider } from 'photstatt-ui'

import { createAppRouter } from '@/router'
import type { SystemRole } from '@/types/Account'
import type { NavigationCategory, NavigationLinkItem } from '@/types/Navigation'
import { writeSession } from '@/utils/session'
import NavigationView from '../NavigationView.vue'

//构造挂载导航页的通用测试辅助函数
async function mountNavigationView(options?: {
  role?: SystemRole
  categories?: readonly NavigationCategory[]
  links?: readonly NavigationLinkItem[]
}) {
  const role = options?.role ?? 'user'
  writeSession(
    role === 'admin'
      ? { email: '575026356@qq.com', displayName: '系统管理员', systemRole: 'admin' }
      : { email: 'demo@photstatt.local', displayName: '演示用户', systemRole: 'user' },
  )

  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/navigation')
  await router.isReady()

  const Host = defineComponent({
    setup() {
      return () =>
        h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
          h(UiMessageProvider, null, () =>
            h(NavigationView, {
              ...(options?.categories ? { categories: options.categories } : {}),
              ...(options?.links ? { links: options.links } : {}),
            }),
          ),
        )
    },
  })

  const wrapper = mount(Host, {
    global: {
      plugins: [pinia, router],
    },
  })
  await flushPromises()
  return { wrapper, router }
}

//验证导航卡片渲染、检索与权限控制
describe('NavigationView.vue', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders categorized internal, external and placeholder links for normal user', async () => {
    const { wrapper } = await mountNavigationView({ role: 'user' })

    expect(wrapper.text()).toContain('PHOTSTATT / SITE NAVIGATION')
    expect(wrapper.text()).toContain('核心工作区')
    expect(wrapper.text()).toContain('个人计划')
    expect(wrapper.text()).toContain('GitHub 仓库')
    expect(wrapper.text()).toContain('面向外部的公开数据服务页面')
    expect(wrapper.text()).not.toContain('文档维护指南')
    expect(wrapper.text()).not.toContain('API 接口文档')

    expect(wrapper.find('a.nav-card--internal[href="/"]').exists()).toBe(true)
    expect(wrapper.find('a.nav-card--internal[href="/friends"]').exists()).toBe(true)
    expect(
      wrapper
        .find('a.nav-card--external[href="https://github.com/PhotstattTeam/photstatt_vue"]')
        .attributes('target'),
    ).toBe('_blank')
    expect(wrapper.find('.nav-card--placeholder').exists()).toBe(true)
    expect(wrapper.find('.nav-card--placeholder').attributes('aria-disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('unlocks admin-only navigation entries for admin role', async () => {
    const { wrapper } = await mountNavigationView({ role: 'admin' })

    expect(wrapper.text()).toContain('文档维护指南')
    expect(wrapper.text()).toContain('API 接口文档')
    expect(wrapper.find('a.nav-card--internal[href="/docs/how-to-add-docs"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('filters by category button group and keyword, and shows not-found card when unmatched', async () => {
    const { wrapper } = await mountNavigationView({ role: 'user' })

    const extBtn = wrapper
      .findAll('[role="group"][aria-label="导航分类筛选"] button')
      .find((node) => node.text().includes('扩展与外链'))
    expect(extBtn).toBeDefined()
    expect(extBtn!.attributes('aria-pressed')).toBe('false')

    await extBtn!.trigger('click')
    expect(extBtn!.attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('.nav-card')).toHaveLength(2)
    expect(wrapper.find('.nav-groups').text()).toContain('友情链接')
    expect(wrapper.find('.nav-groups').text()).toContain('API')
    expect(wrapper.find('.nav-groups').text()).not.toContain('API 接口文档')
    expect(wrapper.find('.nav-groups').text()).not.toContain('个人计划')

    const input = wrapper.find('input[type="search"]')
    await input.setValue('不存在的链接词条')
    expect(wrapper.find('.nav-search-empty').exists()).toBe(true)
    expect(wrapper.find('.state-character__image').attributes('src')).toBe('/state/NotFound-ren.webp')

    const resetBtn = wrapper.findAll('button').find((node) => node.text().trim() === '清空筛选')
    expect(resetBtn).toBeDefined()
    await resetBtn!.trigger('click')

    expect(wrapper.find('.nav-search-empty').exists()).toBe(false)
    expect(wrapper.findAll('.nav-card').length).toBeGreaterThan(2)
    wrapper.unmount()
  })

  it('renders clean empty panel when no links are configured', async () => {
    const { wrapper } = await mountNavigationView({ categories: [], links: [] })

    expect(wrapper.text()).toContain('当前暂无可访问的导航入口')
    expect(wrapper.find('.nav-filter-card').exists()).toBe(false)
    wrapper.unmount()
  })
})
