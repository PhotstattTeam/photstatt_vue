//本地 Markdown 帮助文档扫描与权限过滤仓储
//二期替换为后端 HttpDocsRepository 实施服务端鉴权。

import { DOC_CATEGORIES } from '@/content/docs/categories'
import type { SystemRole } from '@/types/Account'
import type { DocArticle, DocCategory } from '@/types/Docs'
import { parseMarkdownDoc } from '@/utils/markdown'
import {
  DocsRepositoryError,
  type DocsAccessContext,
  type DocsRepository,
} from './docs-repository'

//自动扫描 Markdown 文档原文与本地图片资产
const MARKDOWN_FILES = import.meta.glob<string>('/src/content/docs/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export const DOC_ASSETS: Readonly<Record<string, string>> = import.meta.glob<string>(
  '/src/content/docs/**/*.{png,jpg,jpeg,gif,webp,svg,avif}',
  {
    import: 'default',
    eager: true,
  },
)

//定义本地文档仓储可选依赖项
export interface LocalDocsRepositoryOptions {
  categories?: readonly DocCategory[]
  articles?: readonly DocArticle[]
  markdownFiles?: Readonly<Record<string, string>>
  assets?: Readonly<Record<string, string>>
  baseUrl?: string
}

//拷贝单篇文档对象并补齐默认可见性
function cloneArticle(article: DocArticle): DocArticle {
  return {
    ...article,
    visibility: article.visibility ?? 'all',
  }
}

//判断目标角色是否有权查看指定文档
function canRoleAccessArticle(article: DocArticle, role: SystemRole = 'user'): boolean {
  if ((article.visibility ?? 'all') === 'admin') {
    return role === 'admin'
  }
  return true
}
//未显式传 role 时默认按普通用户最小权限处理，防止越权泄漏

//批量解析 Markdown 源文件并按 slug 去重
export function loadArticlesFromMarkdownFiles(
  markdownFiles: Readonly<Record<string, string>>,
  options: {
    assets?: Readonly<Record<string, string>>
    baseUrl?: string
  } = {},
): DocArticle[] {
  const seenSlugs = new Set<string>()
  const articles: DocArticle[] = []

  const entries = Object.entries(markdownFiles).sort(([pathA], [pathB]) =>
    pathA.localeCompare(pathB),
  )

  for (const [sourcePath, raw] of entries) {
    const parsed = parseMarkdownDoc(sourcePath, raw, {
      assets: options.assets,
      baseUrl: options.baseUrl,
    })
    if (!parsed || seenSlugs.has(parsed.slug)) continue

    seenSlugs.add(parsed.slug)
    articles.push(parsed)
  }

  return articles
}

//基于本地 Markdown 的文档仓储实现
export class LocalDocsRepository implements DocsRepository {
  private readonly categories: readonly DocCategory[]
  private readonly articles: readonly DocArticle[]

  constructor(options: LocalDocsRepositoryOptions = {}) {
    this.categories = options.categories ?? DOC_CATEGORIES
    if (options.articles) {
      this.articles = options.articles
    } else {
      this.articles = loadArticlesFromMarkdownFiles(options.markdownFiles ?? MARKDOWN_FILES, {
        assets: options.assets ?? DOC_ASSETS,
        baseUrl: options.baseUrl,
      })
    }
  }

  //返回按顺序排列的文档分类列表
  async listCategories(): Promise<DocCategory[]> {
    return [...this.categories].sort((a, b) => a.order - b.order).map((item) => ({ ...item }))
  }

  //按当前访问角色过滤并返回可见文档快照
  async listArticles(context?: DocsAccessContext): Promise<DocArticle[]> {
    const role = context?.role ?? 'user'
    return this.articles
      .filter((article) => canRoleAccessArticle(article, role))
      .map(cloneArticle)
  }

  //按 slug 查找单篇文档并执行角色访问校验
  async getArticleBySlug(slug: string, context?: DocsAccessContext): Promise<DocArticle | null> {
    const normalized = slug.trim()
    if (!normalized) return null

    const matched = this.articles.find((article) => article.slug === normalized)
    if (!matched) return null

    if (!canRoleAccessArticle(matched, context?.role ?? 'user')) {
      throw new DocsRepositoryError('FORBIDDEN', '')
    }

    return cloneArticle(matched)
  }
  //一期抛空消息由页面展示默认文案，二期后端返回具体原因时优先覆盖展示
}

//导出默认本地文档仓储单例
export const localDocsRepository = new LocalDocsRepository()
