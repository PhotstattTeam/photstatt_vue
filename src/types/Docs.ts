//文档中心分类、正文块与文章领域类型定义
//二期接入后端文档接口时，可直接复用本文件类型。

//定义使用指南两个分类标识
export const DOC_CATEGORY_IDS = ['getting_started', 'guides'] as const

//由分类常量推导分类联合类型
export type DocCategoryId = (typeof DOC_CATEGORY_IDS)[number]

//定义内置几何封面主题样式枚举
export type DocCoverVariant = 'blueprint' | 'grid' | 'timeline' | 'shield' | 'filter' | 'insights'
//当文章未配置外部封面图时，按主题绘制网站风格的几何封面

//定义文档分类元信息结构
export interface DocCategory {
  id: DocCategoryId
  label: string
  description: string
  order: number
}

//定义结构化文档正文块联合类型
export type DocBlock =
  | {
      type: 'heading'
      text: string
    }
  | {
      type: 'paragraph'
      text: string
    }
  | {
      type: 'list'
      items: readonly string[]
    }
  | {
      type: 'callout'
      tone: 'info' | 'warning'
      title: string
      text: string
    }
  | {
      type: 'code'
      label?: string
      content: string
    }
//采用结构化块替代原生 HTML 渲染，避免额外 Markdown 依赖与 XSS 风险

//定义单篇帮助文档实体结构
export interface DocArticle {
  slug: string
  title: string
  categoryId: DocCategoryId
  publishedAt: string
  pinned?: boolean
  coverImage?: string
  coverVariant: DocCoverVariant
  blocks: readonly DocBlock[]
}
//publishedAt 统一使用 YYYY-MM-DD 格式，便于按字典序稳定排序
