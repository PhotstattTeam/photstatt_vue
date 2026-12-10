//帮助文档字数、排序、筛选与相邻篇单元测试

import { describe, expect, it } from 'vitest'

import type { DocArticle } from '@/types/Docs'
import {
  countArticleWords,
  countTextWords,
  filterDocArticlesByCategory,
  getAdjacentDocArticles,
  isDocCategoryId,
  sortDocArticles,
} from '../docs'

//构造测试用文档样本数据
const SAMPLE_ARTICLES: DocArticle[] = [
  {
    slug: 'guide-b',
    title: '功能指南 B',
    categoryId: 'guides',
    publishedAt: '2026-12-03',
    coverVariant: 'filter',
    blocks: [{ type: 'paragraph', text: '测试正文' }],
  },
  {
    slug: 'quickstart-pinned',
    title: '置顶入门指南',
    categoryId: 'getting_started',
    publishedAt: '2026-12-01',
    pinned: true,
    coverVariant: 'blueprint',
    blocks: [
      { type: 'heading', text: '使用说明' },
      { type: 'paragraph', text: 'Photstatt 个人计划使用指南。' },
      { type: 'list', items: ['新建计划', '筛选日程'] },
      { type: 'callout', tone: 'info', title: '提示', text: '支持深浅色' },
      { type: 'code', content: '2026-12-06' },
    ],
  },
  {
    slug: 'guide-a',
    title: '功能指南 A',
    categoryId: 'guides',
    publishedAt: '2026-12-03',
    coverVariant: 'insights',
    blocks: [{ type: 'paragraph', text: '指南内容' }],
  },
]

//验证分类标识校验与中英文字数统计
describe('docs utils', () => {
  it('validates category ids strictly', () => {
    expect(isDocCategoryId('getting_started')).toBe(true)
    expect(isDocCategoryId('guides')).toBe(true)
    expect(isDocCategoryId('announcements')).toBe(false)
    expect(isDocCategoryId('unknown')).toBe(false)
    expect(isDocCategoryId(null)).toBe(false)
  })

  it('counts mixed Chinese characters and English/version tokens accurately', () => {
    expect(countTextWords('Photstatt 指南 2026 已更新！')).toBe(7)
    expect(countTextWords('   ')).toBe(0)
    expect(countArticleWords(SAMPLE_ARTICLES[1]!)).toBe(29)
  })

  it('sorts pinned first then publishedAt desc then slug asc without mutating input', () => {
    const snapshot = SAMPLE_ARTICLES.map((item) => item.slug)
    const sorted = sortDocArticles(SAMPLE_ARTICLES)

    expect(sorted.map((item) => item.slug)).toEqual(['quickstart-pinned', 'guide-a', 'guide-b'])
    expect(SAMPLE_ARTICLES.map((item) => item.slug)).toEqual(snapshot)
  })

  it('filters articles by category and resolves adjacent prev/next items', () => {
    expect(filterDocArticlesByCategory(SAMPLE_ARTICLES, null)).toHaveLength(3)
    expect(filterDocArticlesByCategory(SAMPLE_ARTICLES, 'guides').map((item) => item.slug)).toEqual(
      ['guide-a', 'guide-b'],
    )

    const middle = getAdjacentDocArticles(SAMPLE_ARTICLES, 'guide-a')
    expect(middle.prev?.slug).toBe('quickstart-pinned')
    expect(middle.next?.slug).toBe('guide-b')

    const first = getAdjacentDocArticles(SAMPLE_ARTICLES, 'quickstart-pinned')
    expect(first.prev).toBeNull()
    expect(first.next?.slug).toBe('guide-a')

    const missing = getAdjacentDocArticles(SAMPLE_ARTICLES, 'not-exist')
    expect(missing).toEqual({ prev: null, next: null })
  })
})
