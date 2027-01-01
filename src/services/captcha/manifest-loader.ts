//人机验证静态图片清单加载与 Schema 校验
//从 public/captcha/manifest.json 读取自定义分类与 key/value 图片映射

import { isPlainRecord } from '@/utils/storage'
import {
  hasAsciiControlChars,
  isSafeHttpUrl,
  isSafeRasterDataImageUrl,
  isSafeRootRelativePath,
  normalizeBaseUrl,
} from '@/utils/url'
import {
  CaptchaPoolError,
  type CaptchaCategoryConfig,
  type CaptchaManifest,
  type CaptchaManifestItem,
} from './types'

export const CAPTCHA_MANIFEST_VERSION = 1
export const CAPTCHA_GRID_SIZE = 9
export const MIN_CAPTCHA_CATEGORIES = 2
export const DEFAULT_CAPTCHA_DIR = 'captcha'
export const DEFAULT_MANIFEST_FILENAME = 'manifest.json'

const FORBIDDEN_CATEGORY_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

export interface LoadCaptchaManifestOptions {
  manifestUrl?: string
  baseUrl?: string
  fetchFn?: typeof fetch
  signal?: AbortSignal
}

//剥离查询串与片段后检查路径是否包含 .. 目录穿越（含百分号编码形式）
function hasPathTraversal(rawPath: string): boolean {
  const pathOnly = rawPath.split(/[?#]/, 1)[0] ?? ''
  if (!pathOnly) return true
  if (pathOnly.split('/').some((segment) => segment === '..')) return true
  try {
    const decoded = decodeURIComponent(pathOnly)
    if (decoded.includes('\\') || decoded.split('/').some((segment) => segment === '..')) {
      return true
    }
  } catch {
    return true
  }
  return false
}

//解析清单中的图片路径：严格校验协议白名单，支持外链、位图 data URL、站点根路径与相对 public/captcha/ 文件名
export function resolveCaptchaAssetUrl(src: string, baseUrl?: string): string {
  const trimmed = src.trim()
  if (!trimmed || hasAsciiControlChars(trimmed)) return ''

  if (/^https?:/i.test(trimmed)) {
    return isSafeHttpUrl(trimmed) ? trimmed : ''
  }

  if (/^data:/i.test(trimmed)) {
    return isSafeRasterDataImageUrl(trimmed) ? trimmed : ''
  }

  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)) {
    return ''
  }

  //统一拦截一切反斜杠，防止在站内根路径分支被提前放行
  if (trimmed.includes('\\')) {
    return ''
  }

  const base = normalizeBaseUrl(baseUrl)
  if (trimmed.startsWith('/')) {
    if (!isSafeRootRelativePath(trimmed) || hasPathTraversal(trimmed)) return ''
    if (base !== '/' && trimmed.startsWith(base)) return trimmed
    return `${base}${trimmed.slice(1)}`
  }

  const cleaned = trimmed.replace(/^\.\//, '')
  if (!cleaned || hasPathTraversal(cleaned)) {
    return ''
  }

  if (cleaned.startsWith(`${DEFAULT_CAPTCHA_DIR}/`)) {
    return `${base}${cleaned}`
  }

  return `${base}${DEFAULT_CAPTCHA_DIR}/${cleaned}`
}

//校验并规范化 manifest JSON，确保至少 2 个有效分类且总图数 >= 9
export function parseCaptchaManifest(raw: unknown, baseUrl?: string): CaptchaManifest {
  if (!isPlainRecord(raw)) {
    throw new CaptchaPoolError('MANIFEST_INVALID', '题库清单格式无效：根节点必须为 JSON 对象')
  }

  if (raw.version !== CAPTCHA_MANIFEST_VERSION) {
    throw new CaptchaPoolError(
      'MANIFEST_INVALID',
      `题库清单版本不受支持（仅支持 version: ${CAPTCHA_MANIFEST_VERSION}）`,
    )
  }

  if (!isPlainRecord(raw.categories)) {
    throw new CaptchaPoolError('MANIFEST_INVALID', '题库清单缺少有效的 categories 分类表')
  }

  const categories: Record<string, CaptchaCategoryConfig> = Object.create(null)
  for (const [rawValue, config] of Object.entries(raw.categories)) {
    const value = rawValue.trim()
    if (!value || FORBIDDEN_CATEGORY_KEYS.has(value)) continue

    let label = ''
    if (typeof config === 'string') {
      label = config.trim()
    } else if (isPlainRecord(config) && typeof config.label === 'string') {
      label = config.label.trim()
    }

    if (label) {
      categories[value] = { label }
    }
  }

  if (!Array.isArray(raw.items)) {
    throw new CaptchaPoolError('MANIFEST_INVALID', '题库清单缺少有效的 items 图片列表')
  }

  const seenKeys = new Set<string>()
  const seenSrcs = new Set<string>()
  const items: CaptchaManifestItem[] = []
  const populatedCategories = new Set<string>()

  for (const entry of raw.items) {
    if (!isPlainRecord(entry)) continue

    const key =
      typeof entry.key === 'string' || typeof entry.key === 'number' ? String(entry.key).trim() : ''
    const rawSrc = typeof entry.src === 'string' ? entry.src.trim() : ''
    const value =
      typeof entry.value === 'string' || typeof entry.value === 'number'
        ? String(entry.value).trim()
        : ''

    if (
      !key ||
      seenKeys.has(key) ||
      !rawSrc ||
      !value ||
      !Object.prototype.hasOwnProperty.call(categories, value)
    ) {
      continue
    }

    const resolvedSrc = resolveCaptchaAssetUrl(rawSrc, baseUrl)
    if (!resolvedSrc || seenSrcs.has(resolvedSrc)) continue

    seenKeys.add(key)
    seenSrcs.add(resolvedSrc)
    populatedCategories.add(value)
    items.push({
      key,
      src: resolvedSrc,
      value,
    })
  }

  if (populatedCategories.size < MIN_CAPTCHA_CATEGORIES || items.length < CAPTCHA_GRID_SIZE) {
    throw new CaptchaPoolError(
      'INSUFFICIENT_IMAGES',
      `题库图片不足：至少需要 ${MIN_CAPTCHA_CATEGORIES} 个分类且合计不少于 ${CAPTCHA_GRID_SIZE} 张有效图片`,
    )
  }

  return {
    version: CAPTCHA_MANIFEST_VERSION,
    categories,
    items,
  }
}

//从 public/captcha/manifest.json 运行时加载题库清单（每次刷新支持热替换图片与配置）
export async function loadCaptchaManifest(
  options: LoadCaptchaManifestOptions = {},
): Promise<CaptchaManifest> {
  const base = normalizeBaseUrl(options.baseUrl)
  const manifestUrl =
    options.manifestUrl ?? `${base}${DEFAULT_CAPTCHA_DIR}/${DEFAULT_MANIFEST_FILENAME}`
  const fetchImpl = options.fetchFn ?? globalThis.fetch

  if (typeof fetchImpl !== 'function') {
    throw new CaptchaPoolError('MANIFEST_LOAD_FAILED', '当前运行环境不支持加载本地题库清单')
  }

  let response: Response
  try {
    response = await fetchImpl(manifestUrl, {
      cache: 'no-cache',
      ...(options.signal ? { signal: options.signal } : {}),
    })
  } catch {
    throw new CaptchaPoolError('MANIFEST_LOAD_FAILED', '无法读取题库清单，请检查 public/captcha/manifest.json')
  }

  if (!response.ok) {
    throw new CaptchaPoolError(
      'MANIFEST_LOAD_FAILED',
      `题库清单加载失败（HTTP ${response.status}），请检查 public/captcha/manifest.json`,
    )
  }

  let json: unknown
  try {
    json = await response.json()
  } catch {
    throw new CaptchaPoolError('MANIFEST_INVALID', '题库清单 JSON 解析失败，请检查语法格式')
  }

  return parseCaptchaManifest(json, base)
}
