//本地帮助文档仓储单元测试
//二期新增远程仓储时，可复用本套契约断言。

import { describe, expect, it } from 'vitest'

import { DOC_ARTICLES, DOC_CATEGORIES } from '@/data/docs'
import { LocalDocsRepository } from '../local-docs-repository'

//验证文档读取、快照与查找
describe('LocalDocsRepository', () => {
  it('returns sorted categories and cloned articles from built-in dataset', async () => {
    const repo = new LocalDocsRepository()
    const categories = await repo.listCategories()
    const articles = await repo.listArticles()

    expect(categories.map((item) => item.id)).toEqual(DOC_CATEGORIES.map((item) => item.id))
    expect(articles).toHaveLength(DOC_ARTICLES.length)

    articles[0]!.title = '被篡改的标题'
    const freshArticles = await repo.listArticles()
    expect(freshArticles[0]!.title).toBe(DOC_ARTICLES[0]!.title)
  })

  it('finds article by trimmed slug and returns null when missing', async () => {
    const repo = new LocalDocsRepository()

    const found = await repo.getArticleBySlug('  personal-plan-quickstart  ')
    expect(found?.slug).toBe('personal-plan-quickstart')

    expect(await repo.getArticleBySlug('unknown-slug')).toBeNull()
    expect(await repo.getArticleBySlug('   ')).toBeNull()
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
