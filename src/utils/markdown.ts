//Markdown 解析、图片映射与安全渲染工具
//二期接入后端文档时复用渲染与净化函数。

import DOMPurify from 'dompurify'
import MarkdownIt from 'markdown-it'

import {
  DOC_COVER_VARIANTS,
  isDocCategoryId,
  isDocVisibility,
  type DocArticle,
  type DocCategoryId,
  type DocCoverVariant,
  type DocVisibility,
} from '@/types/Docs'
import {
  hasAsciiControlChars,
  isSafeHttpUrl,
  isSafeRasterDataImageUrl,
  isSafeRootRelativePath,
  normalizeBaseUrl,
} from '@/utils/url'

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

//判断未知值是否为合法封面主题
function isCoverVariant(value: string): value is DocCoverVariant {
  return (DOC_COVER_VARIANTS as readonly string[]).includes(value)
}

//去除未加引号 YAML 标量末尾的空白加 # 注释
function stripInlineYamlComment(raw: string): string {
  const commentMatch = /[ \t]+#/.exec(raw)
  return commentMatch ? raw.slice(0, commentMatch.index).trim() : raw
}

//解析简易 YAML 标量（支持成对单双引号与行尾注释剥离）
function parseYamlScalar(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''

  if (trimmed.startsWith('"')) {
    let value = ''
    for (let index = 1; index < trimmed.length; index += 1) {
      const char = trimmed[index]
      if (char === '\\' && index + 1 < trimmed.length) {
        const next = trimmed[index + 1]
        if (next === '"' || next === '\\') {
          value += next
          index += 1
          continue
        }
      }
      if (char === '"') {
        const trailing = trimmed.slice(index + 1).trim()
        if (!trailing || trailing.startsWith('#')) {
          return value.trim()
        }
        break
      }
      value += char
    }
  } else if (trimmed.startsWith("'")) {
    let value = ''
    for (let index = 1; index < trimmed.length; index += 1) {
      const char = trimmed[index]
      if (char === "'" && trimmed[index + 1] === "'") {
        value += "'"
        index += 1
        continue
      }
      if (char === "'") {
        const trailing = trimmed.slice(index + 1).trim()
        if (!trailing || trailing.startsWith('#')) {
          return value.trim()
        }
        break
      }
      value += char
    }
  }

  return stripInlineYamlComment(trimmed)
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
    const value = parseYamlScalar(trimmed.slice(separatorIndex + 1))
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

//解析文档中的封面或正文图片地址（支持相对路径资源、public 根路径与白名单外链）
export function resolveDocAssetUrl(rawSrc: string, options: DocAssetResolveOptions = {}): string {
  const trimmed = rawSrc.trim()
  if (!trimmed || hasAsciiControlChars(trimmed)) return ''

  //仅放行合法 http/https 外链与位图 Base64 Data URL（静态文档不接受临时 blob: 地址）
  if (isSafeHttpUrl(trimmed) || isSafeRasterDataImageUrl(trimmed)) {
    return trimmed
  }

  //仅放行单斜杠开头的站点根路径（拦截 //evil.com 与 /\evil.com）
  if (isSafeRootRelativePath(trimmed)) {
    const base = normalizeBaseUrl(options.baseUrl)
    return `${base}${trimmed.slice(1)}`
  }

  //拦截任何未纳入白名单的协议（如 data:text/html、data:image/svg+xml、file://、javascript:）与协议相对路径（含反斜杠绕过）
  if (
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.startsWith('\\')
  ) {
    return ''
  }

  //基于 Markdown 源文件路径匹配 Vite 打包收集的静态图片（先剥离 ?query / #hash）
  if (options.sourcePath && options.assets) {
    const pathWithoutQuery = trimmed.split(/[?#]/, 1)[0] ?? ''
    if (!pathWithoutQuery) return ''

    const resolvedKey = resolvePosixPath(options.sourcePath, pathWithoutQuery)
    const directMatch = options.assets[resolvedKey]
    if (directMatch) return directMatch

    try {
      const decodedKey = decodeURIComponent(resolvedKey)
      if (decodedKey !== resolvedKey) {
        const decodedMatch = options.assets[decodedKey]
        if (decodedMatch) return decodedMatch
      }
    } catch {
      //非法百分号编码（如 ./bad%zz.png）跳过解码匹配，避免整页渲染抛出 URIError
    }
  }

  //已拦截控制字符、一切未在白名单的协议（含 data:image/svg+xml）与 //、/\，仅剩纯相对路径安全回退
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
    if (segment && isDocCategoryId(segment)) {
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
  if (!slug || /[/\\?#\s]/.test(slug)) return null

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
  const categoryId: DocCategoryId = isDocCategoryId(rawCategory)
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

//提取用于字数统计的纯文本（去除图片路径、链接地址与 Markdown 标记，线性展开避免未闭合括号回溯）
export function stripMarkdownForWordCount(markdown: string): string {
  return markdown
    .replace(/```[^\n]*\n([\s\S]*?)```/g, ' $1 ')
    .replace(/!\[([^\]]*)\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g, ' $1 ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[`*_~|]/g, ' ')
    .trim()
}

type MarkdownRenderEnv = Record<PropertyKey, unknown> & {
  docAssetOptions?: DocAssetResolveOptions
}

//创建模块级单例 MarkdownIt 实例，按次通过 env.docAssetOptions 传入图片映射配置
function createSharedMarkdownRenderer() {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: false,
  })

  //放行与 url.ts 一致的位图 Data URL（含 avif/jpg），其余协议继续交给 markdown-it 默认安全校验
  const defaultValidateLink = md.validateLink.bind(md)
  md.validateLink = (url: string): boolean => {
    const trimmed = url.trim()
    if (/^data:/i.test(trimmed)) {
      return isSafeRasterDataImageUrl(trimmed)
    }
    return defaultValidateLink(url)
  }

  const defaultImageRender =
    md.renderer.rules.image ??
    ((tokens, idx, renderOptions, _env, self) => self.renderToken(tokens, idx, renderOptions))

  md.renderer.rules.image = (tokens, idx, renderOptions, env, self) => {
    const token = tokens[idx]
    if (token) {
      const renderEnv = env as MarkdownRenderEnv | undefined
      const rawSrc = String(token.attrGet('src') ?? '')
      const resolvedSrc = resolveDocAssetUrl(rawSrc, renderEnv?.docAssetOptions)
      if (!resolvedSrc) {
        return ''
      }
      token.attrSet('src', resolvedSrc)
      token.attrSet('loading', 'lazy')
      token.attrSet('referrerpolicy', 'no-referrer')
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
      const href = String(token.attrGet('href') ?? '').trim()
      if (isSafeHttpUrl(href)) {
        token.attrSet('target', '_blank')
        token.attrSet('rel', 'noopener noreferrer')
      } else if (href.startsWith('//') || href.startsWith('/\\') || href.startsWith('\\')) {
        if (token.attrs) {
          token.attrs = token.attrs.filter(([attrName]) => attrName !== 'href')
        }
      }
    }
    return defaultLinkOpenRender(tokens, idx, renderOptions, env, self)
  }

  const defaultTableOpenRender =
    md.renderer.rules.table_open ??
    ((tokens, idx, renderOptions, _env, self) => self.renderToken(tokens, idx, renderOptions))
  const defaultTableCloseRender =
    md.renderer.rules.table_close ??
    ((tokens, idx, renderOptions, _env, self) => self.renderToken(tokens, idx, renderOptions))

  md.renderer.rules.table_open = (tokens, idx, renderOptions, env, self) =>
    `<div class="doc-table-scroll">${defaultTableOpenRender(tokens, idx, renderOptions, env, self)}`

  md.renderer.rules.table_close = (tokens, idx, renderOptions, env, self) =>
    `${defaultTableCloseRender(tokens, idx, renderOptions, env, self)}</div>`

  return md
}

const sharedMarkdownRenderer = createSharedMarkdownRenderer()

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

type PurifierInstance = ReturnType<typeof DOMPurify>

let docPurifier: PurifierInstance | null = null

//剥离 ASCII 空白后检查是否为协议相对或反斜杠开头的危险跳转地址
function isUnsafeDocUrl(raw: string): boolean {
  if (!raw || hasAsciiControlChars(raw)) return true
  const stripped = raw.replace(/\s+/g, '')
  return (
    !stripped ||
    stripped.startsWith('//') ||
    stripped.startsWith('/\\') ||
    stripped.startsWith('\\')
  )
}

//创建独立 DOMPurify 实例并注册属性加固钩子，避免污染全应用其他 DOMPurify.sanitize 调用
function getDocPurifier(): PurifierInstance {
  if (docPurifier) return docPurifier
  const instance =
    typeof window !== 'undefined' && typeof DOMPurify === 'function'
      ? DOMPurify(window)
      : DOMPurify

  instance.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href')?.trim() ?? ''
      if (isUnsafeDocUrl(href)) {
        node.removeAttribute('href')
      }
      const target = node.getAttribute('target')?.trim() ?? ''
      if (target === '_blank') {
        node.setAttribute('rel', 'noopener noreferrer')
      } else if (target) {
        node.removeAttribute('target')
      }
    }

    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src')?.trim() ?? ''
      if (isUnsafeDocUrl(src) || (/^data:/i.test(src) && !isSafeRasterDataImageUrl(src))) {
        node.removeAttribute('src')
      } else if (node.hasAttribute('src')) {
        node.setAttribute('referrerpolicy', 'no-referrer')
      }
    }

    const id = node.getAttribute('id')
    if (id && !id.startsWith('doc-heading-')) {
      node.removeAttribute('id')
    }
  })

  docPurifier = instance
  return instance
}

//统一净化文档 HTML（供本地渲染与二期后端直出 HTML 共用，保证安全口径唯一且不污染全局单例）
export function sanitizeDocHtml(html: string): string {
  if (!html) return ''
  return getDocPurifier().sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel', 'loading', 'id', 'referrerpolicy'],
    FORBID_TAGS: [
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'option',
      'iframe',
      'object',
      'embed',
      'area',
      'map',
      'video',
      'audio',
      'source',
    ],
    FORBID_ATTR: ['style', 'srcset'],
  })
}

//将 Markdown 文本渲染为安全 HTML，并同步为标题注入唯一锚点 ID 与提取大纲列表
export function renderMarkdownWithToc(
  markdown: string,
  options: DocAssetResolveOptions = {},
): RenderedMarkdownResult {
  if (!markdown.trim()) {
    return { html: '', headings: [] }
  }

  const env: MarkdownRenderEnv = { docAssetOptions: options }
  const tokens = sharedMarkdownRenderer.parse(markdown, env)
  const headings: MarkdownHeading[] = []
  const usedIds = new Set<string>()

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (!token || token.type !== 'heading_open') continue

    const level = Number(token.tag.slice(1))
    if (!Number.isInteger(level) || level < 1 || level > 4) continue

    const inlineToken = tokens[index + 1]
    const text = extractHeadingText(inlineToken?.children, inlineToken?.content ?? '')
    if (!text) continue

    const slug = slugifyHeading(text)
    const baseId = `doc-heading-${slug || `section-${headings.length + 1}`}`
    let id = baseId
    let suffix = 2
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`
      suffix += 1
    }
    usedIds.add(id)

    token.attrSet('id', id)
    headings.push({ id, text, level })
  }

  const rawHtml = sharedMarkdownRenderer.renderer.render(
    tokens,
    sharedMarkdownRenderer.options,
    env,
  )
  const html = sanitizeDocHtml(rawHtml)

  return { html, headings }
}

//将 Markdown 文本渲染为经过 DOMPurify 净化的安全 HTML
export function renderMarkdown(markdown: string, options: DocAssetResolveOptions = {}): string {
  return renderMarkdownWithToc(markdown, options).html
}
