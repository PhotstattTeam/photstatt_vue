//帮助文档分类、可见性与实体类型定义
//二期接入后端文档接口时复用本文件类型。

//定义帮助文档分类标识常量
export const DOC_CATEGORY_IDS = ['getting_started', 'guides'] as const

//推导文档分类联合类型
export type DocCategoryId = (typeof DOC_CATEGORY_IDS)[number]

//校验任意值是否为合法文档分类标识
export function isDocCategoryId(value: unknown): value is DocCategoryId {
  return typeof value === 'string' && (DOC_CATEGORY_IDS as readonly string[]).includes(value)
}

//定义文档阅读可见性级别常量
export const DOC_VISIBILITIES = ['all', 'admin'] as const

//推导文档可见性联合类型
export type DocVisibility = (typeof DOC_VISIBILITIES)[number]
//all 表示所有登录用户可见，admin 表示仅系统管理员可见

//校验未知值是否为合法文档可见性
export function isDocVisibility(value: unknown): value is DocVisibility {
  return value === 'all' || value === 'admin'
}

//定义内置几何封面主题常量
export const DOC_COVER_VARIANTS = [
  'blueprint',
  'grid',
  'timeline',
  'shield',
  'filter',
  'insights',
] as const

//推导封面主题联合类型
export type DocCoverVariant = (typeof DOC_COVER_VARIANTS)[number]
//未配置外部封面图时按主题绘制网站风格几何封面

//定义文档分类元信息结构
export interface DocCategory {
  id: DocCategoryId
  label: string
  description: string
  order: number
}

//定义单篇 Markdown 帮助文档实体结构
export interface DocArticle {
  slug: string
  title: string
  categoryId: DocCategoryId
  publishedAt: string
  visibility?: DocVisibility
  pinned?: boolean
  coverImage?: string
  coverVariant: DocCoverVariant
  content: string
  sourcePath?: string
}
//publishedAt 统一采用 YYYY-MM-DD 格式，visibility 缺省按 all 处理
