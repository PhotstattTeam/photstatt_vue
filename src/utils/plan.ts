//个人计划字段清洗、标签与图片处理工具
//二期将本地图片压缩替换为后端上传接口。

import {
  DEFAULT_PLAN_TAG_COLOR,
  MAX_PLAN_IMAGE_COUNT,
  MAX_PLAN_IMAGE_NAME_LENGTH,
  MAX_PLAN_TAG_COUNT,
  MAX_PLAN_TAG_LABEL_LENGTH,
  PLAN_STATUSES,
  type PersonalPlan,
  type PlanImage,
  type PlanStatus,
  type PlanTag,
} from '../types/TodoConstant'

//校验常量、正则与图片压缩参数
const VALID_PLAN_STATUSES: ReadonlySet<string> = new Set(PLAN_STATUSES)
const HEX_6_PATTERN = /^#[0-9a-fA-F]{6}$/
const HEX_3_PATTERN = /^#[0-9a-fA-F]{3}$/
const SAFE_DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i

export const ACCEPTED_PLAN_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const
export const ACCEPTED_PLAN_IMAGE_ACCEPT = ACCEPTED_PLAN_IMAGE_TYPES.join(',')
export const MAX_PLAN_IMAGE_INPUT_BYTES = 10 * 1024 * 1024
export const MAX_PLAN_IMAGE_DIMENSION = 1280
export const MAX_PLAN_IMAGE_DATA_URL_LENGTH = 360_000
//单张上限约 250KB 二进制，防止原图撑爆 localStorage 配额

//图片处理错误码与异常类
export type PlanImageErrorCode =
  | 'UNSUPPORTED_TYPE'
  | 'FILE_TOO_LARGE'
  | 'READ_FAILED'
  | 'COMPRESS_TOO_LARGE'
  | 'INVALID_URL'

export class PlanImageError extends Error {
  readonly code: PlanImageErrorCode

  constructor(code: PlanImageErrorCode, message: string) {
    super(message)
    this.name = 'PlanImageError'
    this.code = code
  }
}

//判断未知值是否为普通对象
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

//按码点计算字符串真实长度
function charLength(value: string): number {
  return [...value].length
}
//展开运算符按 Unicode 码点计数，避免 emoji 长度误算

//生成标签或图片唯一标识
export function createPlanAssetId(prefix: 'tag' | 'img'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
//优先使用 randomUUID，旧环境回退时间戳加随机串

//规范化计划标题文本
export function normalizeTitle(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, ' ').trim()
}
//只折叠换行与制表符，保留用户主动输入的普通空格

//规范化计划备注文本
export function normalizeNote(raw: string): string {
  return raw.replace(/\r\n/g, '\n').trim()
}

//校验未知值是否为合法状态
export function isPlanStatus(value: unknown): value is PlanStatus {
  return typeof value === 'string' && VALID_PLAN_STATUSES.has(value)
}

//规范化自定义标签名称
export function normalizeTagLabel(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, ' ').trim()
}

//校验六位十六进制颜色格式
export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_6_PATTERN.test(value.trim())
}

//规范化十六进制颜色值
export function normalizeHexColor(raw: unknown, fallback = DEFAULT_PLAN_TAG_COLOR): string {
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  if (HEX_6_PATTERN.test(trimmed)) {
    return trimmed.toUpperCase()
  }
  if (HEX_3_PATTERN.test(trimmed)) {
    const r = trimmed[1]!
    const g = trimmed[2]!
    const b = trimmed[3]!
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return fallback
}
//支持 #RGB 简写自动展开，非法输入安全回退默认色

//解析十六进制颜色 RGB 通道
export function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex)
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  }
}

//计算十六进制颜色相对亮度
export function getHexColorLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex)
  const toLinear = (channel: number): number => {
    const s = channel / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}
//按 WCAG sRGB 公式算亮度，供标签自动切换黑白高对比文字

//规范化并截断图片名称
export function normalizeImageName(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').trim()
  if (!cleaned) return '图片附件'
  const chars = [...cleaned]
  return chars.length > MAX_PLAN_IMAGE_NAME_LENGTH
    ? chars.slice(0, MAX_PLAN_IMAGE_NAME_LENGTH).join('')
    : cleaned
}

//校验图片地址是否属于安全协议
export function isSafePlanImageSrc(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false

  if (trimmed.startsWith('data:')) {
    return SAFE_DATA_IMAGE_PATTERN.test(trimmed)
  }

  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}
//仅放行位图 Base64 与 http/https，排除 svg 与 javascript 防 XSS

//清洗并去重计划标签数组
export function sanitizePlanTags(rawTags: unknown): PlanTag[] {
  if (!Array.isArray(rawTags)) return []

  const seenLabels = new Set<string>()
  const result: PlanTag[] = []

  for (const item of rawTags) {
    if (result.length >= MAX_PLAN_TAG_COUNT) break
    if (!isRecord(item)) continue

    const label = typeof item.label === 'string' ? normalizeTagLabel(item.label) : ''
    const labelLen = charLength(label)
    if (labelLen < 1 || labelLen > MAX_PLAN_TAG_LABEL_LENGTH) continue

    const dedupeKey = label.toLowerCase()
    if (seenLabels.has(dedupeKey)) continue
    seenLabels.add(dedupeKey)

    const rawId = typeof item.id === 'string' ? item.id.trim() : ''
    result.push({
      id: rawId || createPlanAssetId('tag'),
      label,
      color: normalizeHexColor(item.color),
    })
  }

  return result
}
//按忽略大小写去重并截断上限，脏元素自动丢弃不影响整条计划

//清洗并去重计划图片数组
export function sanitizePlanImages(rawImages: unknown): PlanImage[] {
  if (!Array.isArray(rawImages)) return []

  const seenIds = new Set<string>()
  const seenSrcs = new Set<string>()
  const result: PlanImage[] = []

  for (const item of rawImages) {
    if (result.length >= MAX_PLAN_IMAGE_COUNT) break
    if (!isRecord(item)) continue

    const src = typeof item.src === 'string' ? item.src.trim() : ''
    if (!isSafePlanImageSrc(src) || seenSrcs.has(src)) continue

    const rawId = typeof item.id === 'string' ? item.id.trim() : ''
    const id = rawId && !seenIds.has(rawId) ? rawId : createPlanAssetId('img')
    seenIds.add(id)
    seenSrcs.add(src)

    const name = typeof item.name === 'string' ? normalizeImageName(item.name) : '图片附件'
    result.push({ id, src, name })
  }

  return result
}
//过滤非法协议与重复地址，并保证每张图片 id 唯一

//汇总多条计划的唯一自定义标签
export function collectUniquePlanTags(
  plans: readonly Pick<PersonalPlan, 'tags' | 'updatedAt'>[],
): PlanTag[] {
  const byKey = new Map<string, { tag: PlanTag; updatedAt: number }>()

  for (const plan of plans) {
    const tags = Array.isArray(plan.tags) ? plan.tags : []
    for (const tag of tags) {
      const key = tag.label.trim().toLowerCase()
      if (!key) continue
      const existing = byKey.get(key)
      if (!existing || plan.updatedAt >= existing.updatedAt) {
        byKey.set(key, {
          tag: { ...tag },
          updatedAt: plan.updatedAt,
        })
      }
    }
  }

  return [...byKey.values()].map((entry) => entry.tag)
}
//同名标签保留最近更新计划的配色，便于新建复用最新色值

//按最大边长等比计算缩放尺寸
export function calculateContainedDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_PLAN_IMAGE_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 }
  }
  const longest = Math.max(width, height)
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) }
  }
  const scale = maxDimension / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}
//小图不放大，仅对超出最大边长的大图等比缩小

//读取 Blob 为 Base64 Data URL
export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new PlanImageError('READ_FAILED', '读取图片文件失败，请重新选择'))
      }
    }
    reader.onerror = () => {
      reject(new PlanImageError('READ_FAILED', '读取图片文件失败，请重新选择'))
    }
    reader.readAsDataURL(file)
  })
}

//加载图片元素并附带超时保护
function loadImageElement(src: string, timeoutMs = 3000): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    let settled = false

    const timer = globalThis.setTimeout(() => {
      if (settled) return
      settled = true
      reject(new PlanImageError('READ_FAILED', '图片解析超时，请重试'))
    }, timeoutMs)

    img.onload = () => {
      if (settled) return
      settled = true
      globalThis.clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      if (settled) return
      settled = true
      globalThis.clearTimeout(timer)
      reject(new PlanImageError('READ_FAILED', '图片解析失败，请确认文件未损坏'))
    }
    img.src = src
  })
}
//加超时保护防止损坏文件或无解码器环境永久挂起

//检测当前环境是否支持 Canvas 2D
function canUseCanvas2d(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const probe = document.createElement('canvas')
    return typeof probe.getContext === 'function' && probe.getContext('2d') !== null
  } catch {
    return false
  }
}
//提前探测避免在无 Canvas 实现的测试环境中阻塞等待

//使用 Canvas 按指定参数编码图片
function encodeCanvasImage(
  img: HTMLImageElement,
  maxDimension: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
): string | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  const dims = calculateContainedDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxDimension,
  )
  canvas.width = dims.width
  canvas.height = dims.height

  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, dims.width, dims.height)
  }
  ctx.drawImage(img, 0, 0, dims.width, dims.height)

  try {
    const dataUrl = canvas.toDataURL(mimeType, quality)
    return dataUrl.startsWith(`data:${mimeType};base64,`) ? dataUrl : null
  } catch {
    return null
  }
}
//转 JPEG 前先铺白底，防止透明 PNG 背景变黑

//分档压缩图片至本地存储上限内
async function compressDataUrlWithCanvas(
  rawDataUrl: string,
  maxLength: number = MAX_PLAN_IMAGE_DATA_URL_LENGTH,
): Promise<string | null> {
  if (typeof Image === 'undefined' || !canUseCanvas2d()) {
    return null
  }

  let img: HTMLImageElement
  try {
    img = await loadImageElement(rawDataUrl)
  } catch {
    return null
  }

  const attempts: ReadonlyArray<{ dim: number; quality: number }> = [
    { dim: MAX_PLAN_IMAGE_DIMENSION, quality: 0.84 },
    { dim: MAX_PLAN_IMAGE_DIMENSION, quality: 0.7 },
    { dim: 960, quality: 0.65 },
    { dim: 760, quality: 0.55 },
    { dim: 600, quality: 0.45 },
  ]

  let smallest: string | null = null
  for (const { dim, quality } of attempts) {
    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      const encoded = encodeCanvasImage(img, dim, mime, quality)
      if (!encoded) continue
      if (!smallest || encoded.length < smallest.length) {
        smallest = encoded
      }
      if (encoded.length <= maxLength) {
        return encoded
      }
    }
  }

  return smallest
}
//依次降低尺寸和质量并对比 WebP 与 JPEG，首次达标即返回

//校验并压缩本地上传图片文件
export async function processPlanImageFile(
  file: File,
  options: { maxDataUrlLength?: number } = {},
): Promise<PlanImage> {
  const maxLength = options.maxDataUrlLength ?? MAX_PLAN_IMAGE_DATA_URL_LENGTH
  const normalizedType = file.type.toLowerCase()

  if (
    !ACCEPTED_PLAN_IMAGE_TYPES.includes(
      normalizedType as (typeof ACCEPTED_PLAN_IMAGE_TYPES)[number],
    )
  ) {
    throw new PlanImageError('UNSUPPORTED_TYPE', '仅支持 PNG、JPG、WebP 或 GIF 格式的图片')
  }

  if (file.size > MAX_PLAN_IMAGE_INPUT_BYTES) {
    throw new PlanImageError('FILE_TOO_LARGE', '单张原始图片不能超过 10 MB')
  }

  const rawDataUrl = await readFileAsDataUrl(file)
  if (!isSafePlanImageSrc(rawDataUrl)) {
    throw new PlanImageError('UNSUPPORTED_TYPE', '图片格式不受支持，请重新选择')
  }

  let finalSrc = rawDataUrl
  if (!(normalizedType === 'image/gif' && rawDataUrl.length <= maxLength)) {
    const compressed = await compressDataUrlWithCanvas(rawDataUrl, maxLength)
    if (compressed && compressed.length < finalSrc.length) {
      finalSrc = compressed
    }
  }

  if (finalSrc.length > maxLength) {
    throw new PlanImageError(
      'COMPRESS_TOO_LARGE',
      '图片压缩后仍超出本地存储单张上限（约 250 KB），请换用更小图片或粘贴外链',
    )
  }

  return {
    id: createPlanAssetId('img'),
    src: finalSrc,
    name: normalizeImageName(file.name || '图片附件'),
  }
}
//未超限的小体积 GIF 直接保留原动图，其它格式择优使用压缩结果

//从外链地址构建图片附件实体
export function createPlanImageFromUrl(rawUrl: string, rawName?: string): PlanImage {
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.startsWith('data:') || !isSafePlanImageSrc(trimmed)) {
    throw new PlanImageError('INVALID_URL', '请输入有效的 http:// 或 https:// 图片地址')
  }

  let fallbackName = '外链图片'
  try {
    const parsed = new URL(trimmed)
    const lastSegment = parsed.pathname.split('/').filter(Boolean).pop()
    if (lastSegment) {
      fallbackName = decodeURIComponent(lastSegment)
    }
  } catch {
    //保留默认名称
  }

  return {
    id: createPlanAssetId('img'),
    src: trimmed,
    name: normalizeImageName(rawName?.trim() ? rawName : fallbackName),
  }
}
//自动取 URL 末段作默认文件名，解码失败时安全回退默认文案
