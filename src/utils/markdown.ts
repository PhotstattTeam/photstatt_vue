//Markdown 解析、图片映射与安全渲染工具
//二期接入后端文档时复用渲染与净化函数。

import DOMPurify from 'dompurify'
import MarkdownIt from 'markdown-it'

import {
  DOC_CATEGORY_IDS,
  DOC_COVER_VARIANTS,
  isDocVisibility,
  type DocArticle,
  type DocCategoryId,
  type DocCoverVariant,
  type DocVisibility,
} from '@/types/Docs'

//定义 Frontmatter 解析结果
export interface ParsedFrontmatter {
  attributes: Record<string, string>
  body: string
}

//定义静态资源与渲染配置入参
export interface DocAssetResolveOptions {
  sourcePath?: string
  assets?: Readonly<Record<string, string>>
  baseUrl?: string
}

//定义从 Markdown 正文提取出的标题大纲项
export interface MarkdownHeading {
  id: string
  text: string
  level: number
}

//定义 Markdown 渲染与大纲提取的聚合结果
export interface RenderedMarkdownResult {
  html: string
  headings: MarkdownHeading[]
}

//匹配顶部 YAML Frontmatter 区块（支持 LF 与 CRLF）
const FRONTMATTER_PATTERN = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const FIRST_H1_PATTERN = /^#[ \t]+(.+?)[ \t]*#*(?:\r?\n|$)/

//默认无日期时的稳定兜底值
const DEFAULT_PUBLISHED_AT = '1970-01-01'
const DEFAULT_CATEGORY_ID: DocCategoryId = 'guides'
const DEFAULT_COVER_VARIANT: DocCoverVariant = 'blueprint'

//判断未知值是否为合法文档分类标识
function isCategoryId(value: string): value is DocCategoryId {
  return (DOC_CATEGORY_IDS as readonly string[]).includes(value)
}

//判断未知值是否为合法封面主题
function isCoverVariant(value: string): value is DocCoverVariant {
  return (DOC_COVER_VARIANTS as readonly string[]).includes(value)
}

//规范化站点基础路径
function normalizeBaseUrl(raw?: string): string {
  const base = (raw ?? import.meta.env.BASE_URL ?? '/').trim()
  if (!base) return '/'
  return base.endsWith('/') ? base : `${base}/`
}

//去除 YAML 标量首尾成对引号
function unquoteYamlValue(raw: string): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

//解析简易扁平 YAML Frontmatter 键值对
export function parseFrontmatter(raw: string): ParsedFrontmatter {
  const normalized = raw.replace(/\r\n/g, '\n')
  const match = FRONTMATTER_PATTERN.exec(normalized)
  if (!match) {
    return {
      attributes: {},
      body: normalized.replace(/^\uFEFF/, '').trim(),
    }
  }

  const headerText = match[1] ?? ''
  const attributes: Record<string, string> = {}

  for (const line of headerText.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const separatorIndex = trimmed.indexOf(':')
    if (separatorIndex <= 0) continue

    const key = trimmed.slice(0, separatorIndex).trim()
    const value = unquoteYamlValue(trimmed.slice(separatorIndex + 1))
    if (key) {
      attributes[key] = value
    }
  }

  return {
    attributes,
    body: normalized.slice(match[0].length).trim(),
  }
}

//将相对路径按 POSIX 规则合并并消解 . 与 ..
function resolvePosixPath(fromFilePath: string, relativePath: string): string {
  const normalizedFrom = fromFilePath.replace(/\\/g, '/')
  const dirSegments = normalizedFrom.split('/').slice(0, -1)
  const relSegments = relativePath.replace(/\\/g, '/').split('/')
  const merged: string[] = []

  for (const segment of [...dirSegments, ...relSegments]) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      merged.pop()
      continue
    }
    merged.push(segment)
  }

  return `/${merged.join('/')}`
}

//解析文档中的封面或正文图片地址（支持相对路径资源、public 根路径与外链）
export function resolveDocAssetUrl(rawSrc: string, options: DocAssetResolveOptions = {}): string {
  const trimmed = rawSrc.trim()
  if (!trimmed) return ''

  //拒绝脚本协议，仅放行安全外链与图片 data/blob URL
  if (/^(?:javascript|vbscript):/i.test(trimmed)) {
    return ''
  }

  if (/^(?:https?:|blob:|data:image\/)/i.test(trimmed)) {
    return trimmed
  }

  if (trimmed.startsWith('/')) {
    const base = normalizeBaseUrl(options.baseUrl)
    return `${base}${trimmed.slice(1)}`
  }

  //基于 Markdown 源文件路径匹配 Vite 打包收集的静态图片
  if (options.sourcePath && options.assets) {
    const resolvedKey = resolvePosixPath(options.sourcePath, trimmed)
    const directMatch = options.assets[resolvedKey]
    if (directMatch) return directMatch

    const decodedKey = decodeURIComponent(resolvedKey)
    const decodedMatch = options.assets[decodedKey]
    if (decodedMatch) return decodedMatch
  }

  return trimmed
}

//从文件路径推导默认 slug
function deriveSlugFromPath(sourcePath: string): string {
  const normalized = sourcePath.replace(/\\/g, '/')
  const filename = normalized.split('/').pop() ?? ''
  return filename.replace(/\.md$/i, '').trim()
}

//从父目录名推导默认分类标识
function deriveCategoryFromPath(sourcePath: string): DocCategoryId | null {
  const segments = sourcePath.replace(/\\/g, '/').split('/').filter(Boolean)
  for (let index = segments.length - 2; index >= 0; index -= 1) {
    const segment = segments[index]
    if (segment && isCategoryId(segment)) {
      return segment
    }
  }
  return null
}

//将单份 Markdown 源文件解析为标准 DocArticle 实体
export function parseMarkdownDoc(
  sourcePath: string,
  raw: string,
  options: Omit<DocAssetResolveOptions, 'sourcePath'> = {},
): DocArticle | null {
  const { attributes, body } = parseFrontmatter(raw)

  const slug = (attributes.slug || deriveSlugFromPath(sourcePath)).trim()
  if (!slug) return null

  let title = (attributes.title ?? '').trim()
  let content = body

  //未在 Frontmatter 指定标题时，自动提取正文首个一级标题并避免重复展示
  if (!title) {
    const headingMatch = FIRST_H1_PATTERN.exec(content)
    if (headingMatch?.[1]) {
      title = headingMatch[1].trim()
      content = content.slice(headingMatch[0].length).trim()
    } else {
      title = slug
    }
  }

  const rawCategory = (attributes.categoryId ?? attributes.category ?? '').trim()
  const categoryId: DocCategoryId = isCategoryId(rawCategory)
    ? rawCategory
    : (deriveCategoryFromPath(sourcePath) ?? DEFAULT_CATEGORY_ID)

  const rawDate = (attributes.publishedAt ?? attributes.date ?? '').trim()
  const publishedAt = DATE_PATTERN.test(rawDate) ? rawDate : DEFAULT_PUBLISHED_AT

  const pinnedRaw = (attributes.pinned ?? '').trim().toLowerCase()
  const pinned = pinnedRaw === 'true' || pinnedRaw === '1'

  const rawVisibility = (attributes.visibility ?? attributes.access ?? '').trim().toLowerCase()
  const visibility: DocVisibility = isDocVisibility(rawVisibility) ? rawVisibility : 'all'

  const rawVariant = (attributes.coverVariant ?? '').trim()
  const coverVariant: DocCoverVariant = isCoverVariant(rawVariant)
    ? rawVariant
    : DEFAULT_COVER_VARIANT

  const rawCover = (attributes.coverImage ?? attributes.cover ?? '').trim()
  const coverImage = rawCover
    ? resolveDocAssetUrl(rawCover, {
        sourcePath,
        assets: options.assets,
        baseUrl: options.baseUrl,
      }) || undefined
    : undefined

  return {
    slug,
    title,
    categoryId,
    publishedAt,
    visibility,
    pinned: pinned || undefined,
    coverImage,
    coverVariant,
    content,
    sourcePath,
  }
}

//提取用于字数统计的纯文本（去除图片路径、链接地址与 Markdown 标记）
export function stripMarkdownForWordCount(markdown: string): string {
  return markdown
    .replace(/```[^\n]*\n([\s\S]*?)```/g, ' $1 ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, ' $1 ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[`*_~|]/g, ' ')
    .trim()
}

//创建配置了图片解析与外链属性的 MarkdownIt 实例
function createMarkdownRenderer(options: DocAssetResolveOptions = {}) {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: false,
  })

  const defaultImageRender =
    md.renderer.rules.image ??
    ((tokens, idx, renderOptions, _env, self) => self.renderToken(tokens, idx, renderOptions))

  md.renderer.rules.image = (tokens, idx, renderOptions, env, self) => {
    const token = tokens[idx]
    if (token) {
      const rawSrc = String(token.attrGet('src') ?? '')
      const resolvedSrc = resolveDocAssetUrl(rawSrc, options)
      token.attrSet('src', resolvedSrc)
      token.attrSet('loading', 'lazy')
      token.attrJoin('class', 'doc-md__img')
    }
    return defaultImageRender(tokens, idx, renderOptions, env, self)
  }

  const defaultLinkOpenRender =
    md.renderer.rules.link_open ??
    ((tokens, idx, renderOptions, _env, self) => self.renderToken(tokens, idx, renderOptions))

  md.renderer.rules.link_open = (tokens, idx, renderOptions, env, self) => {
    const token = tokens[idx]
    if (token) {
      const href = String(token.attrGet('href') ?? '')
      if (/^https?:\/\//i.test(href)) {
        token.attrSet('target', '_blank')
        token.attrSet('rel', 'noopener noreferrer')
      }
    }
    return defaultLinkOpenRender(tokens, idx, renderOptions, env, self)
  }

  return md
}

//将标题纯文本转为合法且易读的 HTML 锚点 ID
function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\u4e00-\u9fffA-Za-z0-9\s_-]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

//从 markdown-it inline token 中提取干净的标题可读文本
function extractHeadingText(
  children: ReadonlyArray<{ type: string; content: string }> | null | undefined,
  fallback: string,
): string {
  if (!children || children.length === 0) {
    return fallback.trim()
  }

  let text = ''
  for (const child of children) {
    if (child.type === 'text' || child.type === 'code_inline') {
      text += child.content
    }
  }
  return text.trim() || fallback.trim()
}

//将 Markdown 文本渲染为安全 HTML，并同步为标题注入唯一锚点 ID 与提取大纲列表
export function renderMarkdownWithToc(
  markdown: string,
  options: DocAssetResolveOptions = {},
): RenderedMarkdownResult {
  if (!markdown.trim()) {
    return { html: '', headings: [] }
  }

  const renderer = createMarkdownRenderer(options)
  const env: Record<string, unknown> = {}
  const tokens = renderer.parse(markdown, env)
  const headings: MarkdownHeading[] = []
  const usedIds = new Map<string, number>()

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (!token || token.type !== 'heading_open') continue

    const level = Number(token.tag.slice(1))
    if (!Number.isInteger(level) || level < 1 || level > 4) continue

    const inlineToken = tokens[index + 1]
    const text = extractHeadingText(inlineToken?.children, inlineToken?.content ?? '')
    if (!text) continue

    const baseId = slugifyHeading(text) || `section-${headings.length + 1}`
    const seenCount = usedIds.get(baseId) ?? 0
    usedIds.set(baseId, seenCount + 1)
    const id = seenCount === 0 ? baseId : `${baseId}-${seenCount + 1}`

    token.attrSet('id', id)
    headings.push({ id, text, level })
  }

  const rawHtml = renderer.renderer.render(tokens, renderer.options, env)
  const html = DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['target', 'rel', 'loading', 'id'],
  })

  return { html, headings }
}

//将 Markdown 文本渲染为经过 DOMPurify 净化的安全 HTML
export function renderMarkdown(markdown: string, options: DocAssetResolveOptions = {}): string {
  return renderMarkdownWithToc(markdown, options).html
}
