//帮助文档页目录树、大卡片与 Markdown 正文阅读集成测试

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { UiConfigProvider, UiMessageProvider } from 'photstatt-ui'

import type { SystemRole } from '@/types/Account'
import { DocsRepositoryError, type DocsRepository } from '@/repositories/docs-repository'
import { LocalDocsRepository } from '@/repositories/local-docs-repository'
import { createAppRouter } from '@/router'
import { writeSession } from '@/utils/session'
import DocsPage from '../docs.vue'

//构造测试用 Markdown 文档集与本地图片资产
const SAMPLE_MARKDOWN_FILES: Record<string, string> = {
  '/src/content/docs/personal-plan-quickstart.md': [
    '---',
    'title: 创建与管理你的个人计划',
    'categoryId: getting_started',
    'publishedAt: 2026-12-06',
    'pinned: true',
    'coverVariant: timeline',
    '---',
    '',
    '登录后进入「个人计划」主页即可管理日程。',
  ].join('\n'),
  '/src/content/docs/account-login-guide.md': [
    '---',
    'title: 账号注册、登录与退出说明',
    'categoryId: getting_started',
    'publishedAt: 2026-12-05',
    'coverVariant: grid',
    '---',
    '',
    '支持本地账号注册与演示登录。',
  ].join('\n'),
  '/src/content/docs/plan-search-guide.md': [
    '---',
    'title: 按关键词与日期查找计划',
    'categoryId: guides',
    'publishedAt: 2026-12-04',
    'coverVariant: filter',
    '---',
    '',
    '## 筛选技巧',
    '',
    '支持同时按**关键词**与有效日期过滤。',
    '',
    '### 按关键词查找',
    '',
    '支持多词空格组合检索。',
    '',
    '### 按日期查找',
    '',
    '支持跨天日程重叠筛选。',
    '',
    '> 快速恢复全部列表：点击清空筛选按钮即可。',
    '',
    '![筛选界面截图](./assets/search-bar.png)',
    '',
    '<script>window.__xss = true</script>',
  ].join('\n'),
  '/src/content/docs/admin-ops-guide.md': [
    '---',
    'title: 管理员维护手册',
    'categoryId: guides',
    'publishedAt: 2026-12-07',
    'visibility: admin',
    'coverVariant: shield',
    '---',
    '',
    '## 文档维护规范',
    '',
    '仅系统管理员可见的操作说明。',
  ].join('\n'),
}

const SAMPLE_ASSETS: Record<string, string> = {
  '/src/content/docs/assets/search-bar.png': '/assets/search-bar.hash.png',
}

function createSampleRepo() {
  return new LocalDocsRepository({
    markdownFiles: SAMPLE_MARKDOWN_FILES,
    assets: SAMPLE_ASSETS,
  })
}

//构造挂载帮助文档页的通用辅助函数
async function mountDocsPage(
  initialPath = '/docs',
  repository: DocsRepository = createSampleRepo(),
  assets: Readonly<Record<string, string>> = SAMPLE_ASSETS,
  role: SystemRole = 'user',
) {
  writeSession(
    role === 'admin'
      ? { email: '575026356@qq.com', displayName: '系统管理员', systemRole: 'admin' }
      : { email: 'demo@photstatt.local', displayName: '演示用户', systemRole: 'user' },
  )
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push(initialPath)
  await router.isReady()

  const Host = defineComponent({
    setup() {
      return () =>
        h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
          h(UiMessageProvider, null, () => h(DocsPage, { repository, assets })),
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

//验证文档空态、目录筛选与 Markdown 阅读态
describe('docs.vue', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders clean empty state when no visible docs exist for normal user', async () => {
    const { wrapper } = await mountDocsPage('/docs', new LocalDocsRepository())

    expect(wrapper.find('.docs-empty-panel').exists()).toBe(true)
    expect(wrapper.text()).toContain('当前暂无可查阅的帮助文档')
    expect(wrapper.findAll('.doc-card')).toHaveLength(0)
    wrapper.unmount()
  })

  it('blocks normal user from admin-only doc with 403 card and allows admin with badge', async () => {
    const { wrapper: userWrapper } = await mountDocsPage('/docs/admin-ops-guide')

    expect(userWrapper.find('.docs-access-denied').exists()).toBe(true)
    expect(userWrapper.text()).toContain('暂无访问权限')
    expect(userWrapper.text()).toContain(
      '该文档仅限管理员查看，如果你认为自己需要访问，请联系管理员。',
    )
    expect(userWrapper.find('.docs-access-denied .state-character__image').attributes('src')).toBe(
      '/state/illegalAction-ren.webp',
    )
    expect(userWrapper.find('.docs-toc').exists()).toBe(false)
    userWrapper.unmount()

    const customForbiddenRepo: DocsRepository = {
      listCategories: async () => [],
      listArticles: async () => [],
      getArticleBySlug: async () => {
        throw new DocsRepositoryError('FORBIDDEN', '仅限指定项目成员查看该文档。')
      },
    }
    const { wrapper: customForbiddenWrapper } = await mountDocsPage(
      '/docs/project-only',
      customForbiddenRepo,
    )
    expect(customForbiddenWrapper.find('.docs-access-denied').exists()).toBe(true)
    expect(customForbiddenWrapper.text()).toContain('仅限指定项目成员查看该文档。')
    customForbiddenWrapper.unmount()

    const { wrapper: adminListWrapper } = await mountDocsPage(
      '/docs',
      createSampleRepo(),
      SAMPLE_ASSETS,
      'admin',
    )
    expect(adminListWrapper.findAll('.doc-card')).toHaveLength(4)
    expect(adminListWrapper.text()).toContain('管理员维护手册')
    expect(adminListWrapper.text()).toContain('仅管理员')
    adminListWrapper.unmount()

    const { wrapper: adminReaderWrapper } = await mountDocsPage(
      '/docs/admin-ops-guide',
      createSampleRepo(),
      SAMPLE_ASSETS,
      'admin',
    )
    expect(adminReaderWrapper.find('.doc-reader').exists()).toBe(true)
    expect(adminReaderWrapper.find('.doc-reader__title').text()).toContain('管理员维护手册')
    expect(adminReaderWrapper.find('.doc-reader__tags').text()).toContain('仅管理员')
    expect(adminReaderWrapper.find('.docs-toc').exists()).toBe(true)
    adminReaderWrapper.unmount()
  })

  it('renders breadcrumbs, collapsible sidebar folders and all document cards', async () => {
    const { wrapper } = await mountDocsPage('/docs')

    expect(wrapper.find('.docs-topbar').text()).toContain('主页')
    expect(wrapper.find('.docs-topbar').text()).toContain('帮助文档')
    expect(wrapper.find('.docs-toc').exists()).toBe(false)
    expect(wrapper.findAll('.docs-tree__folder')).toHaveLength(2)
    expect(wrapper.findAll('.doc-card')).toHaveLength(3)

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
    expect(wrapper.findAll('.doc-card')).toHaveLength(3)
    wrapper.unmount()
  })

  it('renders Markdown article reader with images and XSS sanitization, and navigates back', async () => {
    const { wrapper, router } = await mountDocsPage('/docs/plan-search-guide')

    expect(wrapper.find('.doc-reader').exists()).toBe(true)
    expect(wrapper.find('.doc-reader__title').text()).toContain('按关键词与日期查找计划')
    expect(wrapper.find('.doc-reader__markdown h2').text()).toBe('筛选技巧')
    expect(wrapper.find('.doc-reader__markdown h2').attributes('id')).toBe('doc-heading-筛选技巧')
    expect(wrapper.find('.docs-workspace--with-toc').exists()).toBe(true)
    expect(wrapper.find('.docs-toc').exists()).toBe(true)
    expect(wrapper.find('.docs-toc__title').text()).toBe('本页面索引')

    const tocLinks = wrapper.findAll('.docs-toc__link')
    expect(tocLinks.map((node) => node.text())).toEqual(['筛选技巧', '按关键词查找', '按日期查找'])
    expect(wrapper.findAll('.docs-toc__item--depth-0')).toHaveLength(1)
    expect(wrapper.findAll('.docs-toc__item--depth-1')).toHaveLength(2)

    await tocLinks[1]!.trigger('click')
    expect(tocLinks[1]!.classes()).toContain('docs-toc__link--active')

    expect(wrapper.find('.doc-reader__markdown blockquote').text()).toContain('快速恢复全部列表')
    expect(wrapper.find('.doc-reader__markdown img').attributes('src')).toBe(
      '/assets/search-bar.hash.png',
    )
    expect(wrapper.find('.doc-reader__markdown script').exists()).toBe(false)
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
    expect(wrapper.findAll('.doc-card')).toHaveLength(1)
    wrapper.unmount()
  })

  it('renders not-found fallback for invalid slug and returns to docs root', async () => {
    const { wrapper, router } = await mountDocsPage('/docs/missing-article')

    expect(wrapper.find('.docs-not-found').exists()).toBe(true)
    expect(wrapper.text()).toContain('未找到该文档')
    expect(wrapper.find('.docs-not-found .state-character--cutout').exists()).toBe(true)
    expect(wrapper.find('.docs-not-found .state-character__image').attributes('src')).toBe(
      '/state/NotFound-ren.webp',
    )

    const returnButton = wrapper
      .findAll('button')
      .find((node) => node.text().includes('返回帮助文档'))
    expect(returnButton).toBeDefined()

    await returnButton!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/docs')
    expect(wrapper.findAll('.doc-card')).toHaveLength(3)
    wrapper.unmount()
  })

  it('toggles mobile directory drawer and falls back cover artwork on image load error', async () => {
    const customRepo = new LocalDocsRepository({
      articles: [
        {
          slug: 'broken-cover-doc',
          title: '封面回退测试',
          categoryId: 'getting_started',
          publishedAt: '2026-12-06',
          coverVariant: 'timeline',
          coverImage: '/docs/broken-cover.png',
          content: '测试封面回退。',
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

  it('prevents list/breadcrumb flash during checkingAccess and isolates slug check errors from other docs', async () => {
    let rejectCheck!: (error: unknown) => void
    let shouldFailHidden = true

    const asyncCheckRepo: DocsRepository = {
      listCategories: async () => [
        { id: 'getting_started', label: '快速上手', description: '入门说明', order: 1 },
      ],
      listArticles: async () => [
        {
          slug: 'public-guide',
          title: '公开文档',
          categoryId: 'getting_started',
          publishedAt: '2026-12-06',
          visibility: 'all',
          coverVariant: 'blueprint',
          content: '## 公开内容\n\n正常可读。',
        },
      ],
      getArticleBySlug: async (slug) => {
        if (slug === 'restricted-doc') {
          return new Promise((_, reject) => {
            rejectCheck = reject
          })
        }
        if (slug === 'missing-doc') {
          throw new DocsRepositoryError('NOT_FOUND', '未找到文档')
        }
        if (slug === 'broken-doc' && shouldFailHidden) {
          throw new DocsRepositoryError('LOAD_FAILED', '权限服务暂不可用')
        }
        return null
      },
    }

    const { wrapper, router } = await mountDocsPage('/docs', asyncCheckRepo)
    expect(wrapper.findAll('.doc-card')).toHaveLength(1)

    //从列表切到隐藏文档：校验未返回前既不应渲染列表卡片，也不应闪现“文档不存在”面包屑
    await router.push('/docs/restricted-doc')
    expect(wrapper.findAll('.doc-card')).toHaveLength(0)
    expect(wrapper.find('.docs-topbar').text()).not.toContain('文档不存在')

    rejectCheck(new DocsRepositoryError('FORBIDDEN', '仅管理员可查'))
    await flushPromises()
    expect(wrapper.find('.docs-access-denied').exists()).toBe(true)

    //仓储抛 NOT_FOUND 应保留 404，而非进入错误重试卡片
    await router.push('/docs/missing-doc')
    await flushPromises()
    expect(wrapper.find('.docs-not-found').exists()).toBe(true)

    //单篇探查抛 LOAD_FAILED 进入错误态，但切到正常公开文档后错误态必须清除
    await router.push('/docs/broken-doc')
    await flushPromises()
    expect(wrapper.text()).toContain('权限服务暂不可用')

    shouldFailHidden = false
    await router.push('/docs/public-guide')
    await flushPromises()
    expect(wrapper.find('.doc-reader').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('权限服务暂不可用')
    wrapper.unmount()
  })

  it('updates Vue Router route.hash when clicking a heading link in DocToc', async () => {
    const { wrapper, router } = await mountDocsPage('/docs/plan-search-guide')
    await flushPromises()

    const tocLinks = wrapper.findAll('.docs-toc__link')
    expect(tocLinks.length).toBeGreaterThanOrEqual(2)
    const targetHref = tocLinks[1]!.attributes('href')!
    await tocLinks[1]!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.hash).not.toContain('%25')
    expect(decodeURIComponent(router.currentRoute.value.hash)).toBe(targetHref)
    wrapper.unmount()
  })
})
