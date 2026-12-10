//一期帮助文档本地静态仓储实现
//二期保留为离线兜底或直接替换为远程仓储。

import { DOC_ARTICLES, DOC_CATEGORIES } from '@/data/docs'
import type { DocArticle, DocBlock, DocCategory } from '@/types/Docs'
import type { DocsRepository } from './docs-repository'

//定义本地文档仓储可选依赖项
export interface LocalDocsRepositoryOptions {
  categories?: readonly DocCategory[]
  articles?: readonly DocArticle[]
}

//深拷贝单条正文块避免外部误改静态源
function cloneBlock(block: DocBlock): DocBlock {
  if (block.type === 'list') {
    return {
      ...block,
      items: [...block.items],
    }
  }
  return { ...block }
}

//拷贝单篇文档对象保证返回快照独立
function cloneArticle(article: DocArticle): DocArticle {
  return {
    ...article,
    blocks: article.blocks.map(cloneBlock),
  }
}

//本地静态文档仓储实现
export class LocalDocsRepository implements DocsRepository {
  private readonly categories: readonly DocCategory[]
  private readonly articles: readonly DocArticle[]

  constructor(options: LocalDocsRepositoryOptions = {}) {
    this.categories = options.categories ?? DOC_CATEGORIES
    this.articles = options.articles ?? DOC_ARTICLES
  }

  //返回按顺序排列的文档分类列表
  async listCategories(): Promise<DocCategory[]> {
    return [...this.categories].sort((a, b) => a.order - b.order).map((item) => ({ ...item }))
  }

  //返回全部内置文档快照列表
  async listArticles(): Promise<DocArticle[]> {
    return this.articles.map(cloneArticle)
  }

  //按规范化后的 slug 查找单篇文档
  async getArticleBySlug(slug: string): Promise<DocArticle | null> {
    const normalized = slug.trim()
    if (!normalized) return null

    const matched = this.articles.find((article) => article.slug === normalized)
    return matched ? cloneArticle(matched) : null
  }
}
//导出默认本地文档仓储单例
export const localDocsRepository = new LocalDocsRepository()
//测试可通过构造函数注入自定义分类与文章列表
