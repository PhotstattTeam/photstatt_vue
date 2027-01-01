//个人计划字段清洗、标签、图片、任务与进度联动工具
//二期将本地图片压缩替换为后端上传接口。

import {
  DEFAULT_PLAN_TAG_COLOR,
  MAX_PLAN_IMAGE_COUNT,
  MAX_PLAN_IMAGE_NAME_LENGTH,
  MAX_PLAN_TAG_COUNT,
  MAX_PLAN_TAG_LABEL_LENGTH,
  MAX_PLAN_TASK_COUNT,
  MAX_PLAN_TASK_TITLE_LENGTH,
  PLAN_STATUSES,
  PLAN_TASK_STATUSES,
  type PersonalPlan,
  type PlanGroup,
  type PlanImage,
  type PlanStatus,
  type PlanTag,
  type PlanTask,
  type PlanTaskInput,
  type PlanTaskStatus,
} from '../types/TodoConstant'
import { countCodePoints, normalizeEmail } from './account-rules'
import { createPrefixedId, isPlainRecord } from './storage'
import { floorToFiveMinutes, isValidTimestamp } from './time'
import { hasAsciiControlChars, isSafeHttpUrl } from './url'

//校验常量、正则与图片压缩参数
const VALID_PLAN_STATUSES: ReadonlySet<string> = new Set(PLAN_STATUSES)
const VALID_TASK_STATUSES: ReadonlySet<string> = new Set(PLAN_TASK_STATUSES)
const HEX_6_PATTERN = /^#[0-9a-fA-F]{6}$/
const HEX_3_PATTERN = /^#[0-9a-fA-F]{3}$/
const SAFE_DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i

const ACCEPTED_PLAN_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
] as const
export const ACCEPTED_PLAN_IMAGE_ACCEPT = ACCEPTED_PLAN_IMAGE_TYPES.join(',')
const MAX_PLAN_IMAGE_INPUT_BYTES = 10 * 1024 * 1024
const MAX_PLAN_IMAGE_DIMENSION = 1280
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

//判断未知值是否为非数组普通对象（复用公共守卫）
export function isRecord(value: unknown): value is Record<string, unknown> {
  return isPlainRecord(value)
}

//生成标签、图片、任务或计划组唯一标识
export function createPlanAssetId(prefix: 'tag' | 'img' | 'task' | 'group'): string {
  return createPrefixedId(prefix, '-')
}

//折叠换行与制表符为单个空格并去首尾空白（保留用户主动输入的普通空格）
export function normalizeSingleLineText(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, ' ').trim()
}

//规范化计划标题文本
export function normalizeTitle(raw: string): string {
  return normalizeSingleLineText(raw)
}

//规范化计划备注文本
export function normalizeNote(raw: string): string {
  return raw.replace(/\r\n/g, '\n').trim()
}

//校验未知值是否为合法状态
export function isPlanStatus(value: unknown): value is PlanStatus {
  return typeof value === 'string' && VALID_PLAN_STATUSES.has(value)
}

//判断计划是否处于仍需推进的待处理状态（未开始或进行中）
export function isPendingPlan(plan: Pick<PersonalPlan, 'status'>): boolean {
  return plan.status === 'not_started' || plan.status === 'in_progress'
}

//按开始时间升序排列计划，开始时间相同则按创建时间升序
export function sortPlansByStartAt<T extends { startAt: number; createdAt: number }>(
  plans: readonly T[],
): T[] {
  return [...plans].sort((a, b) => a.startAt - b.startAt || a.createdAt - b.createdAt)
}

//按 order 与创建时间升序排列自建计划组
export function sortPlanGroups(groups: readonly PlanGroup[]): PlanGroup[] {
  return [...groups].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

//生成用于去重和筛选比较的标签键（去首尾空白并转小写）
export function tagKey(label: string): string {
  return label.trim().toLowerCase()
}

//规范化自定义标签名称
export function normalizeTagLabel(raw: string): string {
  return normalizeSingleLineText(raw)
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
function parseHexRgb(hex: string): { r: number; g: number; b: number } {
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
  const cleaned = normalizeSingleLineText(raw)
  if (!cleaned) return '图片附件'
  const chars = [...cleaned]
  return chars.length > MAX_PLAN_IMAGE_NAME_LENGTH
    ? chars.slice(0, MAX_PLAN_IMAGE_NAME_LENGTH).join('')
    : cleaned
}

//校验图片地址是否属于安全协议（位图 Base64 Data URL 或合法 http/https 外链）
export function isSafePlanImageSrc(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false

  if (trimmed.startsWith('data:')) {
    return (
      trimmed.length <= MAX_PLAN_IMAGE_DATA_URL_LENGTH &&
      SAFE_DATA_IMAGE_PATTERN.test(trimmed)
    )
  }

  if (hasAsciiControlChars(trimmed)) return false
  return isSafeHttpUrl(trimmed)
}
//Data URL 正则仅匹配安全 ASCII 字符，跳过冗余控制字符循环并直接约束长度上限

//清洗并去重计划标签数组
export function sanitizePlanTags(rawTags: unknown): PlanTag[] {
  if (!Array.isArray(rawTags)) return []

  const seenLabels = new Set<string>()
  const seenIds = new Set<string>()
  const result: PlanTag[] = []

  for (const item of rawTags) {
    if (result.length >= MAX_PLAN_TAG_COUNT) break
    if (!isRecord(item)) continue

    const label = typeof item.label === 'string' ? normalizeTagLabel(item.label) : ''
    const labelLen = countCodePoints(label)
    if (labelLen < 1 || labelLen > MAX_PLAN_TAG_LABEL_LENGTH) continue

    const dedupeKey = tagKey(label)
    if (seenLabels.has(dedupeKey)) continue
    seenLabels.add(dedupeKey)

    const rawId = typeof item.id === 'string' ? item.id.trim() : ''
    const id = rawId && !seenIds.has(rawId) ? rawId : createPlanAssetId('tag')
    seenIds.add(id)
    result.push({
      id,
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
      const key = tagKey(tag.label)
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
function readFileAsDataUrl(file: Blob): Promise<string> {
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

//缓存 Canvas 2D 可用性探测结果（以原型 getContext 引用作键，避免测试环境替身变化后命中旧缓存）
let cachedCanvasGetContext: unknown = null
let cachedCanvas2dSupport: boolean | null = null

//检测当前环境是否支持 Canvas 2D
function canUseCanvas2d(): boolean {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') return false
  const currentGetContext = HTMLCanvasElement.prototype.getContext
  if (cachedCanvas2dSupport !== null && cachedCanvasGetContext === currentGetContext) {
    return cachedCanvas2dSupport
  }
  try {
    const probe = document.createElement('canvas')
    const supported = typeof probe.getContext === 'function' && probe.getContext('2d') !== null
    probe.width = 0
    probe.height = 0
    cachedCanvasGetContext = currentGetContext
    cachedCanvas2dSupport = supported
    return supported
  } catch {
    cachedCanvasGetContext = currentGetContext
    cachedCanvas2dSupport = false
    return false
  }
}
//提前探测避免在无 Canvas 实现的测试环境中阻塞等待

//使用复用 Canvas 按指定参数编码图片
function encodeCanvasImage(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  maxDimension: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
): string | null {
  const dims = calculateContainedDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxDimension,
  )
  canvas.width = dims.width
  canvas.height = dims.height

  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, dims.width, dims.height)
  } else {
    ctx.clearRect(0, 0, dims.width, dims.height)
  }
  ctx.drawImage(img, 0, 0, dims.width, dims.height)

  try {
    const dataUrl = canvas.toDataURL(mimeType, quality)
    return dataUrl.startsWith(`data:${mimeType};base64,`) ? dataUrl : null
  } catch {
    return null
  }
}
//转 JPEG 前先铺白底，转 WebP 前清画布防止上一轮像素残留

//分档压缩图片至本地存储上限内（复用单个 Canvas 并在 finally 归零释放显存）
async function compressDataUrlWithCanvas(
  rawDataUrl: string,
  maxLength: number = MAX_PLAN_IMAGE_DATA_URL_LENGTH,
): Promise<string | null> {
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return null
  }

  let canvas: HTMLCanvasElement | null = null
  let ctx: CanvasRenderingContext2D | null = null
  try {
    canvas = document.createElement('canvas')
    ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
  } catch {
    canvas = null
    ctx = null
  }
  if (!canvas || !ctx) {
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
    return null
  }

  //解码失败必须抛出 PlanImageError('READ_FAILED')，禁止静默吞错放行伪造损坏图片
  try {
    const img = await loadImageElement(rawDataUrl)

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
        const encoded = encodeCanvasImage(canvas, ctx, img, dim, mime, quality)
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
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
//依次降低尺寸和质量并对比 WebP 与 JPEG，首次达标即返回并始终归零释放画布像素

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
  if (rawDataUrl.startsWith('data:') && !SAFE_DATA_IMAGE_PATTERN.test(rawDataUrl)) {
    throw new PlanImageError('UNSUPPORTED_TYPE', '图片格式不受支持，请重新选择')
  }

  let finalSrc = rawDataUrl
  if (normalizedType === 'image/gif' && rawDataUrl.length <= maxLength) {
    //浏览器支持 Canvas 2D 解码时同样验证 GIF 确实可解码，拒绝伪造假动图
    if (typeof Image !== 'undefined' && canUseCanvas2d()) {
      await loadImageElement(rawDataUrl)
    }
  } else {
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

//校验未知值是否为合法任务状态
export function isPlanTaskStatus(value: unknown): value is PlanTaskStatus {
  return typeof value === 'string' && VALID_TASK_STATUSES.has(value)
}

//将任意数字钳制为 0–100 整数百分比
export function clampPlanProgress(value: unknown, fallback = 0): number {
  const num =
    typeof value === 'number' && Number.isFinite(value)
      ? value
      : Number.isFinite(fallback)
        ? fallback
        : 0
  return Math.max(0, Math.min(100, Math.round(num)))
}

//统计计划任务总数与已完成数
export function countCompletedTasks(tasks?: readonly PlanTask[] | null): {
  completed: number
  total: number
} {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return { completed: 0, total: 0 }
  }
  let completed = 0
  for (const task of tasks) {
    if (task.status === 'completed') {
      completed += 1
    }
  }
  return { completed, total: tasks.length }
}

//按任务完成比例计算 0–100 进度；无任务时返回 null
export function calculateTaskProgress(tasks?: readonly PlanTask[] | null): number | null {
  const { completed, total } = countCompletedTasks(tasks)
  if (total === 0) return null
  return Math.round((completed / total) * 100)
}

//根据是否人工覆盖决定当前应生效的进度值
export function resolvePlanProgress(
  tasks: readonly PlanTask[] | null | undefined,
  currentProgress: number | undefined,
  progressManualOverride: boolean | undefined,
): number {
  const safeCurrent = clampPlanProgress(currentProgress, 0)
  if (progressManualOverride === true) {
    return safeCurrent
  }
  const autoProgress = calculateTaskProgress(tasks)
  return autoProgress !== null ? autoProgress : safeCurrent
}
//已人工覆盖时始终保留手填数值，避免任务状态变化静默覆盖人工进度

//手动设置进度并锁定人工覆盖标记
export function applyManualProgress(value: number): {
  progress: number
  progressManualOverride: true
} {
  return {
    progress: clampPlanProgress(value, 0),
    progressManualOverride: true,
  }
}

//恢复自动计算进度：取消人工覆盖，有任务时立即按任务完成比例回算
export function restoreAutoProgress(
  tasks: readonly PlanTask[] | null | undefined,
  fallbackProgress = 0,
): {
  progress: number
  progressManualOverride: false
} {
  const autoProgress = calculateTaskProgress(tasks)
  return {
    progress: autoProgress !== null ? autoProgress : clampPlanProgress(fallbackProgress, 0),
    progressManualOverride: false,
  }
}

//清洗读取自存储的任务数组，丢弃损坏条目并按 order 排序重编号
export function sanitizePlanTasks(rawTasks: unknown): PlanTask[] {
  if (!Array.isArray(rawTasks)) return []

  const seenIds = new Set<string>()
  const result: PlanTask[] = []

  for (const item of rawTasks) {
    if (result.length >= MAX_PLAN_TASK_COUNT) break
    if (!isRecord(item)) continue

    const title = typeof item.title === 'string' ? normalizeTitle(item.title) : ''
    const len = countCodePoints(title)
    if (len < 1 || len > MAX_PLAN_TASK_TITLE_LENGTH) continue

    const status: PlanTaskStatus = isPlanTaskStatus(item.status) ? item.status : 'todo'
    const rawId = typeof item.id === 'string' ? item.id.trim() : ''
    const id = rawId && !seenIds.has(rawId) ? rawId : createPlanAssetId('task')
    seenIds.add(id)

    const order =
      typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : result.length
    const dueAt = isValidTimestamp(item.dueAt) ? floorToFiveMinutes(item.dueAt) : null
    const assigneeEmail =
      typeof item.assigneeEmail === 'string' && item.assigneeEmail.trim()
        ? item.assigneeEmail.trim().toLowerCase()
        : null

    result.push({
      id,
      title,
      status,
      order,
      dueAt,
      assigneeEmail,
    })
  }

  return result
    .sort((a, b) => a.order - b.order)
    .map((task, index) => ({
      ...task,
      order: index,
    }))
}

//规范化并校验提交的任务入参数组；非法条目返回错误提示消息
export function normalizePlanTaskInputs(
  rawTasks?: readonly PlanTaskInput[],
): { tasks: PlanTask[]; error: string | null } {
  if (rawTasks === undefined) {
    return { tasks: [], error: null }
  }
  if (!Array.isArray(rawTasks)) {
    return { tasks: [], error: '计划任务格式不合法' }
  }
  if (rawTasks.length > MAX_PLAN_TASK_COUNT) {
    return { tasks: [], error: `单条计划最多包含 ${MAX_PLAN_TASK_COUNT} 个任务` }
  }

  const seenIds = new Set<string>()
  const result: PlanTask[] = []

  for (let i = 0; i < rawTasks.length; i += 1) {
    const item = rawTasks[i]
    if (!isRecord(item)) {
      return { tasks: [], error: '计划任务条目格式不合法' }
    }
    const title = typeof item.title === 'string' ? normalizeTitle(item.title) : ''
    const len = countCodePoints(title)
    if (len < 1 || len > MAX_PLAN_TASK_TITLE_LENGTH) {
      return {
        tasks: [],
        error: `任务标题须为 1–${MAX_PLAN_TASK_TITLE_LENGTH} 个字符`,
      }
    }
    if (!isPlanTaskStatus(item.status)) {
      return { tasks: [], error: '任务状态不合法' }
    }

    let dueAt: number | null = null
    if (item.dueAt !== undefined && item.dueAt !== null) {
      if (!isValidTimestamp(item.dueAt)) {
        return { tasks: [], error: '任务截止时间必须为合法时间戳' }
      }
      dueAt = floorToFiveMinutes(item.dueAt)
    }

    const rawId = typeof item.id === 'string' ? item.id.trim() : ''
    const id = rawId && !seenIds.has(rawId) ? rawId : createPlanAssetId('task')
    seenIds.add(id)

    const assigneeEmail =
      typeof item.assigneeEmail === 'string' && item.assigneeEmail.trim()
        ? normalizeEmail(item.assigneeEmail)
        : null

    result.push({
      id,
      title,
      status: item.status,
      order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : i,
      dueAt,
      assigneeEmail,
    })
  }

  return {
    tasks: result
      .sort((a, b) => a.order - b.order)
      .map((task, index) => ({
        ...task,
        order: index,
      })),
    error: null,
  }
}
