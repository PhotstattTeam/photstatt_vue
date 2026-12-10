//帮助文档页目录树、大卡片与正文阅读集成测试

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { UiConfigProvider, UiMessageProvider } from 'photstatt-ui'

import { DOC_ARTICLES } from '@/data/docs'
import { LocalDocsRepository } from '@/repositories/local-docs-repository'
import { createAppRouter } from '@/router'
import { writeSession } from '@/utils/session'
import DocsPage from '../docs.vue'

//构造挂载帮助文档页的通用辅助函数
async function mountDocsPage(initialPath = '/docs', repository = new LocalDocsRepository()) {
  writeSession({ email: 'demo@photstatt.local', displayName: '演示用户' })
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push(initialPath)
  await router.isReady()

  const Host = defineComponent({
    setup() {
      return () =>
        h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
          h(UiMessageProvider, null, () => h(DocsPage, { repository })),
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

//验证文档列表、目录与阅读态
describe('docs.vue', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders breadcrumbs, collapsible sidebar folders and all document cards', async () => {
    const { wrapper } = await mountDocsPage('/docs')

    expect(wrapper.find('.docs-topbar').text()).toContain('主页')
    expect(wrapper.find('.docs-topbar').text()).toContain('帮助文档')
    expect(wrapper.findAll('.docs-tree__folder')).toHaveLength(2)
    expect(wrapper.findAll('.doc-card')).toHaveLength(DOC_ARTICLES.length)

    const firstCard = wrapper.find('.doc-card')
    expect(firstCard.text()).toContain('创建与管理你的个人计划')
    expect(firstCard.text()).toContain('2026-12-06')
    expect(firstCard.text()).toContain('字')
    expect(firstCard.text()).toContain('阅读文档')
    wrapper.unmount()
  })

  it('expands category folder and filters cards, then resets on root click', async () => {
    const { wrapper, router } = await mountDocsPage('/docs')

    const gettingStartedFolder = wrapper
      .findAll('.docs-tree__folder')
      .find((node) => node.text().includes('快速上手'))
    expect(gettingStartedFolder).toBeDefined()

    await gettingStartedFolder!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query.category).toBe('getting_started')
    expect(gettingStartedFolder!.attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('.docs-tree__article')).toHaveLength(2)
    expect(wrapper.findAll('.doc-card')).toHaveLength(2)

    await gettingStartedFolder!.trigger('click')
    await flushPromises()
    expect(gettingStartedFolder!.attributes('aria-expanded')).toBe('false')

    await wrapper.find('.docs-tree__root').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/docs')
    expect(wrapper.findAll('.doc-card')).toHaveLength(DOC_ARTICLES.length)
    wrapper.unmount()
  })

  it('renders structured article reader on /docs/:slug and navigates back to category list', async () => {
    const { wrapper, router } = await mountDocsPage('/docs/plan-search-guide')

    expect(wrapper.find('.doc-reader').exists()).toBe(true)
    expect(wrapper.find('.doc-reader__title').text()).toContain('按关键词与日期查找计划')
    expect(wrapper.find('.doc-reader__callout').text()).toContain('快速恢复全部列表')
    expect(wrapper.find('.docs-topbar').text()).toContain('功能指南')
    expect(wrapper.find('.docs-tree__article--active').text()).toContain('按关键词与日期查找计划')
    expect(wrapper.findAll('.doc-reader__pager-link').length).toBeGreaterThan(0)

    const backButton = wrapper
      .findAll('button')
      .find((node) => node.text().includes('返回文档列表'))
    expect(backButton).toBeDefined()

    await backButton!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/docs')
    expect(router.currentRoute.value.query.category).toBe('guides')
    expect(wrapper.findAll('.doc-card')).toHaveLength(3)
    wrapper.unmount()
  })

  it('renders not-found fallback for invalid slug and returns to docs root', async () => {
    const { wrapper, router } = await mountDocsPage('/docs/missing-article')

    expect(wrapper.find('.docs-not-found').exists()).toBe(true)
    expect(wrapper.text()).toContain('未找到该文档')
    expect(wrapper.find('.docs-not-found .state-character--cutout').exists()).toBe(true)
    expect(wrapper.find('.docs-not-found .state-character__image').attributes('src')).toBe(
      '/state/NotFound-ren.png',
    )

    const returnButton = wrapper
      .findAll('button')
      .find((node) => node.text().includes('返回帮助文档'))
    expect(returnButton).toBeDefined()

    await returnButton!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/docs')
    expect(wrapper.findAll('.doc-card')).toHaveLength(DOC_ARTICLES.length)
    wrapper.unmount()
  })

  it('toggles mobile directory drawer and falls back cover artwork on image load error', async () => {
    const customRepo = new LocalDocsRepository({
      articles: [
        {
          ...DOC_ARTICLES[0]!,
          coverImage: '/docs/broken-cover.png',
        },
      ],
    })
    const { wrapper } = await mountDocsPage('/docs', customRepo)

    const mobileToggle = wrapper.find('.docs-sidebar__mobile-toggle')
    expect(mobileToggle.attributes('aria-expanded')).toBe('false')
    await mobileToggle.trigger('click')
    expect(mobileToggle.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.docs-sidebar__panel--open').exists()).toBe(true)

    const img = wrapper.find('.doc-cover__image')
    expect(img.exists()).toBe(true)
    await img.trigger('error')
    expect(wrapper.find('.doc-cover__image').exists()).toBe(false)
    expect(wrapper.find('.doc-cover__art').exists()).toBe(true)
    wrapper.unmount()
  })
})
