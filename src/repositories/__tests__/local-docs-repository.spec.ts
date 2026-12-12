//本地 Markdown 帮助文档仓储与权限过滤单元测试
//二期新增远程仓储时复用本套契约断言。

import { describe, expect, it } from 'vitest'

import { DOC_CATEGORIES } from '@/content/docs/categories'
import { DocsRepositoryError } from '../docs-repository'
import { LocalDocsRepository } from '../local-docs-repository'

//定义测试用公开与管理员 Markdown 文档样本
const SAMPLE_MARKDOWN_FILES: Record<string, string> = {
  '/src/content/docs/quickstart.md': [
    '---',
    'title: 快速开始',
    'categoryId: getting_started',
    'publishedAt: 2026-12-12',
    'pinned: true',
    'coverVariant: timeline',
    '---',
    '',
    '欢迎使用 Markdown 文档。',
  ].join('\n'),
  '/src/content/docs/guides/search.md': [
    '---',
    'title: 检索说明',
    'publishedAt: 2026-12-11',
    'coverImage: ../assets/search.png',
    '---',
    '',
    '支持关键词和日期筛选。',
  ].join('\n'),
  '/src/content/docs/guides/admin-secret.md': [
    '---',
    'title: 管理员内部指南',
    'publishedAt: 2026-12-12',
    'visibility: admin',
    '---',
    '',
    '仅系统管理员可见。',
  ].join('\n'),
}

const SAMPLE_ASSETS: Record<string, string> = {
  '/src/content/docs/assets/search.png': '/assets/search.hash.png',
}

//验证文档读取、快照隔离与角色可见性过滤
describe('LocalDocsRepository', () => {
  it('hides built-in admin guide from normal users and exposes it to admin', async () => {
    const repo = new LocalDocsRepository()
    const categories = await repo.listCategories()
    const userArticles = await repo.listArticles({ role: 'user' })
    const adminArticles = await repo.listArticles({ role: 'admin' })

    expect(categories.map((item) => item.id)).toEqual(DOC_CATEGORIES.map((item) => item.id))
    expect(userArticles.some((item) => item.slug === 'how-to-add-docs')).toBe(false)
    expect(userArticles.some((item) => item.slug === 'how-to-add-friends')).toBe(false)
    expect(userArticles.some((item) => item.slug === 'how-to-add-navigation-tiles')).toBe(false)
    expect(adminArticles.some((item) => item.slug === 'how-to-add-docs')).toBe(true)
    expect(adminArticles.some((item) => item.slug === 'how-to-add-friends')).toBe(true)
    expect(adminArticles.some((item) => item.slug === 'how-to-add-navigation-tiles')).toBe(true)

    await expect(repo.getArticleBySlug('how-to-add-docs', { role: 'user' })).rejects.toMatchObject({
      name: 'DocsRepositoryError',
      code: 'FORBIDDEN',
    })

    const adminGuide = await repo.getArticleBySlug('how-to-add-docs', { role: 'admin' })
    expect(adminGuide?.title).toBe('如何正确添加文档')
    expect(adminGuide?.visibility).toBe('admin')

    const friendsGuide = await repo.getArticleBySlug('how-to-add-friends', { role: 'admin' })
    expect(friendsGuide?.title).toBe('如何正确的添加友站链接')
    expect(friendsGuide?.visibility).toBe('admin')

    const navGuide = await repo.getArticleBySlug('how-to-add-navigation-tiles', { role: 'admin' })
    expect(navGuide?.title).toBe('如何正确添加导航页面磁贴')
    expect(navGuide?.visibility).toBe('admin')
  })

  it('filters visibility by role, resolves assets and returns cloned snapshots', async () => {
    const repo = new LocalDocsRepository({
      markdownFiles: SAMPLE_MARKDOWN_FILES,
      assets: SAMPLE_ASSETS,
    })

    const userArticles = await repo.listArticles({ role: 'user' })
    expect(userArticles).toHaveLength(2)

    const adminArticles = await repo.listArticles({ role: 'admin' })
    expect(adminArticles).toHaveLength(3)

    const searchDoc = await repo.getArticleBySlug('  search  ', { role: 'user' })
    expect(searchDoc?.title).toBe('检索说明')
    expect(searchDoc?.categoryId).toBe('guides')
    expect(searchDoc?.coverImage).toBe('/assets/search.hash.png')

    await expect(repo.getArticleBySlug('admin-secret', { role: 'user' })).rejects.toBeInstanceOf(
      DocsRepositoryError,
    )
    const adminDoc = await repo.getArticleBySlug('admin-secret', { role: 'admin' })
    expect(adminDoc?.title).toBe('管理员内部指南')

    adminArticles[0]!.title = '被篡改的标题'
    const freshArticles = await repo.listArticles({ role: 'admin' })
    expect(freshArticles[0]!.title).not.toBe('被篡改的标题')

    expect(await repo.getArticleBySlug('unknown-slug', { role: 'admin' })).toBeNull()
    expect(await repo.getArticleBySlug('   ', { role: 'admin' })).toBeNull()
  })

  it('supports injecting custom categories and articles for isolated tests', async () => {
    const repo = new LocalDocsRepository({
      categories: [
        { id: 'guides', label: '指南', description: 'desc', order: 2 },
        { id: 'getting_started', label: '入门', description: 'desc', order: 1 },
      ],
      articles: [],
    })

    const categories = await repo.listCategories()
    expect(categories.map((item) => item.id)).toEqual(['getting_started', 'guides'])
    expect(await repo.listArticles()).toEqual([])
  })
})
