//帮助文档字数统计、排序、筛选与相邻篇工具
//二期接后端文档数据时可复用纯计算逻辑。

import { isDocCategoryId, type DocArticle, type DocCategoryId } from '@/types/Docs'
import { stripMarkdownForWordCount } from './markdown'

export { isDocCategoryId }

//定义文档相邻篇导航结构
export interface AdjacentDocArticles {
  prev: DocArticle | null
  next: DocArticle | null
}

//匹配单个汉字或连续英文数字词条
const WORD_TOKEN_PATTERN = /[\u4e00-\u9fff]|[A-Za-z0-9]+(?:[-_./][A-Za-z0-9]+)*/g
//中文逐字计数、英文与版本号按词计数，避免按 length 把英文单词拆碎

//统计单段文本的字词数量
export function countTextWords(text: string): number {
  const matches = text.match(WORD_TOKEN_PATTERN)
  return matches ? matches.length : 0
}

const articleWordCountCache = new WeakMap<
  Pick<DocArticle, 'content'>,
  { content: string; count: number }
>()

const MAX_WORD_COUNT_CONTENT_CACHE = 200
const contentWordCountCache = new Map<string, number>()

//自动统计整篇 Markdown 文档正文字数（先查 WeakMap 再查有界正文缓存，避免仓储克隆新对象后重复正则扫描）
export function countArticleWords(article: Pick<DocArticle, 'content'>): number {
  const cached = articleWordCountCache.get(article)
  if (cached && cached.content === article.content) {
    return cached.count
  }
  const contentCached = contentWordCountCache.get(article.content)
  if (contentCached !== undefined) {
    articleWordCountCache.set(article, { content: article.content, count: contentCached })
    return contentCached
  }
  const count = countTextWords(stripMarkdownForWordCount(article.content))
  articleWordCountCache.set(article, { content: article.content, count })
  if (contentWordCountCache.size >= MAX_WORD_COUNT_CONTENT_CACHE) {
    const oldestKey = contentWordCountCache.keys().next().value
    if (oldestKey !== undefined) {
      contentWordCountCache.delete(oldestKey)
    }
  }
  contentWordCountCache.set(article.content, count)
  return count
}
//字数直接从 Markdown 正文实时派生，避免手动维护字数字段出现偏差

//按置顶与发布日期倒序排序
export function sortDocArticles(articles: readonly DocArticle[]): DocArticle[] {
  return [...articles].sort((a, b) => {
    const pinnedDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinnedDiff !== 0) return pinnedDiff

    const dateDiff = b.publishedAt.localeCompare(a.publishedAt)
    if (dateDiff !== 0) return dateDiff

    return a.slug.localeCompare(b.slug)
  })
}
//先拷贝再排序，避免直接修改响应式数组触发副作用

//按指定分类筛选文档并保持统一排序（可选跳过已排序输入的重复排序）
export function filterDocArticlesByCategory(
  articles: readonly DocArticle[],
  categoryId: DocCategoryId | null,
  options: { alreadySorted?: boolean } = {},
): DocArticle[] {
  const sorted = options.alreadySorted ? [...articles] : sortDocArticles(articles)
  if (!categoryId) return sorted
  return sorted.filter((article) => article.categoryId === categoryId)
}

//获取当前文章的相邻篇导航（可选跳过已排序输入的重复排序）
export function getAdjacentDocArticles(
  articles: readonly DocArticle[],
  slug: string,
  options: { alreadySorted?: boolean } = {},
): AdjacentDocArticles {
  const sorted = options.alreadySorted ? articles : sortDocArticles(articles)
  const index = sorted.findIndex((article) => article.slug === slug)
  if (index < 0) {
    return { prev: null, next: null }
  }

  return {
    prev: index > 0 ? (sorted[index - 1] ?? null) : null,
    next: index < sorted.length - 1 ? (sorted[index + 1] ?? null) : null,
  }
}
