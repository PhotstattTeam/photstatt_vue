//帮助文档字数统计、排序、筛选与相邻篇工具
//二期接后端文档数据时可复用纯计算逻辑。

import {
  DOC_CATEGORY_IDS,
  type DocArticle,
  type DocBlock,
  type DocCategoryId,
} from '@/types/Docs'

//定义文档相邻篇导航结构
export interface AdjacentDocArticles {
  prev: DocArticle | null
  next: DocArticle | null
}

//匹配单个汉字或连续英文数字词条
const WORD_TOKEN_PATTERN = /[\u4e00-\u9fff]|[A-Za-z0-9]+(?:[-_./][A-Za-z0-9]+)*/g
//中文逐字计数、英文与版本号按词计数，避免按 length 把英文单词拆碎

//校验任意值是否为合法文档分类标识
export function isDocCategoryId(value: unknown): value is DocCategoryId {
  return typeof value === 'string' && (DOC_CATEGORY_IDS as readonly string[]).includes(value)
}

//统计单段文本的字词数量
export function countTextWords(text: string): number {
  const matches = text.match(WORD_TOKEN_PATTERN)
  return matches ? matches.length : 0
}

//提取单个正文块的全部可读文本并计数
function countBlockWords(block: DocBlock): number {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return countTextWords(block.text)
    case 'list':
      return block.items.reduce((sum, item) => sum + countTextWords(item), 0)
    case 'callout':
      return countTextWords(block.title) + countTextWords(block.text)
    case 'code':
      return countTextWords(block.content)
  }
}

//自动统计整篇文档正文字数
export function countArticleWords(article: Pick<DocArticle, 'blocks'>): number {
  return article.blocks.reduce((sum, block) => sum + countBlockWords(block), 0)
}
//字数直接从正文块实时派生，避免手动维护字数字段出现偏差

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

//按指定分类筛选文档并保持统一排序
export function filterDocArticlesByCategory(
  articles: readonly DocArticle[],
  categoryId: DocCategoryId | null,
): DocArticle[] {
  const sorted = sortDocArticles(articles)
  if (!categoryId) return sorted
  return sorted.filter((article) => article.categoryId === categoryId)
}

//获取当前文章的相邻篇导航
export function getAdjacentDocArticles(
  articles: readonly DocArticle[],
  slug: string,
): AdjacentDocArticles {
  const sorted = sortDocArticles(articles)
  const index = sorted.findIndex((article) => article.slug === slug)
  if (index < 0) {
    return { prev: null, next: null }
  }

  return {
    prev: index > 0 ? (sorted[index - 1] ?? null) : null,
    next: index < sorted.length - 1 ? (sorted[index + 1] ?? null) : null,
  }
}
