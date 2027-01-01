//按邮箱隔离的本地个人计划仓储实现
//二期改用后端计划仓储后可删除本文件。

import {
  MAX_PLAN_IMAGE_COUNT,
  MAX_PLAN_NOTE_LENGTH,
  MAX_PLAN_TAG_COUNT,
  MAX_PLAN_TAG_LABEL_LENGTH,
  MAX_PLAN_TITLE_LENGTH,
  type PersonalPlan,
  type PersonalPlanInput,
  type PlanImage,
  type PlanImageInput,
  type PlanTag,
  type PlanTagInput,
  type PlanTask,
} from '@/types/TodoConstant'
import { countCodePoints, normalizeEmail } from '@/utils/account-rules'
import {
  clampPlanProgress,
  createPlanAssetId,
  isPlanStatus,
  isRecord,
  isSafePlanImageSrc,
  isValidHexColor,
  MAX_PLAN_IMAGE_DATA_URL_LENGTH,
  normalizeHexColor,
  normalizeImageName,
  normalizeNote,
  normalizePlanTaskInputs,
  normalizeTagLabel,
  normalizeTitle,
  resolvePlanProgress,
  sanitizePlanImages,
  sanitizePlanTags,
  sanitizePlanTasks,
  sortPlansByStartAt,
  tagKey,
} from '@/utils/plan'
import {
  buildScopedStorageKey,
  createPrefixedId,
  isQuotaExceededError,
  resolveDefaultStorage,
} from '@/utils/storage'
import { floorToFiveMinutes, isValidPlanRange, isValidTimestamp } from '@/utils/time'
import { PlanRepositoryError, type PlanRepository } from './plan-repository'

//定义本地存储键前缀、版本并重导字段上限常量
export const PLANS_STORAGE_KEY_PREFIX = 'photstatt.phase1.plans.v1.'
export const PLANS_STORAGE_VERSION = 1
export { MAX_PLAN_TITLE_LENGTH, MAX_PLAN_NOTE_LENGTH }

//定义本地计划载荷与仓储构造配置
interface StoredPlanPayload {
  version: number
  plans: PersonalPlan[]
}

export interface LocalPlanRepositoryOptions {
  storage?: Storage
}

//深拷贝计划对象防外部篡改
function clonePlan(plan: PersonalPlan): PersonalPlan {
  return {
    ...plan,
    groupId: plan.groupId ?? null,
    progress: clampPlanProgress(plan.progress, 0),
    progressManualOverride: plan.progressManualOverride === true,
    tasks: (plan.tasks ?? []).map((task) => ({ ...task })),
    tags: plan.tags.map((tag) => ({ ...tag })),
    images: plan.images.map((image) => ({ ...image })),
  }
}

//生成全局唯一的个人计划标识
function createPlanId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return createPrefixedId('plan', '-')
}
//优先使用标准 crypto.randomUUID，无该接口的旧环境自动回退时间戳加随机串

//校验并清洗存储中的单条计划数据
function toValidPlan(value: unknown): PersonalPlan | null {
  if (!isRecord(value)) return null

  const id = typeof value.id === 'string' ? value.id.trim() : ''
  const title = typeof value.title === 'string' ? normalizeTitle(value.title) : ''
  const note = typeof value.note === 'string' ? normalizeNote(value.note) : ''
  const rawStartAt = value.startAt
  const rawEndAt = value.endAt
  const status = value.status
  const createdAt = value.createdAt
  const updatedAt = value.updatedAt

  if (
    !id ||
    countCodePoints(title) < 1 ||
    countCodePoints(title) > MAX_PLAN_TITLE_LENGTH ||
    countCodePoints(note) > MAX_PLAN_NOTE_LENGTH ||
    !isValidTimestamp(rawStartAt) ||
    !isValidTimestamp(rawEndAt) ||
    !isPlanStatus(status) ||
    !isValidTimestamp(createdAt) ||
    !isValidTimestamp(updatedAt)
  ) {
    return null
  }

  const startAt = floorToFiveMinutes(rawStartAt)
  const endAt = floorToFiveMinutes(rawEndAt)
  if (!isValidPlanRange(startAt, endAt)) {
    return null
  }

  const groupId =
    typeof value.groupId === 'string' && value.groupId.trim() ? value.groupId.trim() : null
  const tasks = sanitizePlanTasks(value.tasks)
  const progressManualOverride = value.progressManualOverride === true
  const rawProgress =
    typeof value.progress === 'number' && Number.isFinite(value.progress)
      ? clampPlanProgress(value.progress, 0)
      : status === 'completed' && tasks.length === 0
        ? 100
        : 0
  const progress = resolvePlanProgress(tasks, rawProgress, progressManualOverride)

  return {
    id,
    title,
    note,
    startAt,
    endAt,
    status,
    tags: sanitizePlanTags(value.tags),
    images: sanitizePlanImages(value.images),
    source: 'personal',
    groupId,
    progress,
    progressManualOverride,
    tasks,
    createdAt,
    updatedAt,
  }
}
//先按 5 分钟向下取整再比对起止先后，杜绝落入同一 5 分钟桶产出零时长计划；历史缺失字段自动补默认值兼容

//校验并规范化计划标签数组
function validateAndNormalizeTags(rawTags?: PlanTagInput[]): PlanTag[] {
  if (rawTags === undefined) return []
  if (!Array.isArray(rawTags)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '计划标签格式不合法')
  }
  if (rawTags.length > MAX_PLAN_TAG_COUNT) {
    throw new PlanRepositoryError('VALIDATION_ERROR', `单条计划最多添加 ${MAX_PLAN_TAG_COUNT} 个标签`)
  }

  const seenLabels = new Set<string>()
  const seenIds = new Set<string>()
  const result: PlanTag[] = []

  for (const tag of rawTags) {
    if (!isRecord(tag)) {
      throw new PlanRepositoryError('VALIDATION_ERROR', '计划标签条目格式不合法')
    }
    const label = typeof tag.label === 'string' ? normalizeTagLabel(tag.label) : ''
    const labelLen = countCodePoints(label)
    if (labelLen < 1 || labelLen > MAX_PLAN_TAG_LABEL_LENGTH) {
      throw new PlanRepositoryError(
        'VALIDATION_ERROR',
        `标签名称须为 1–${MAX_PLAN_TAG_LABEL_LENGTH} 个字符`,
      )
    }

    const dedupeKey = tagKey(label)
    if (seenLabels.has(dedupeKey)) {
      throw new PlanRepositoryError('VALIDATION_ERROR', `标签「${label}」重复，请勿重复添加`)
    }
    seenLabels.add(dedupeKey)

    const rawColor = typeof tag.color === 'string' ? tag.color.trim() : ''
    if (!isValidHexColor(rawColor)) {
      throw new PlanRepositoryError('VALIDATION_ERROR', '标签颜色须为合法的十六进制色值（如 #2C64B8）')
    }

    const rawId = typeof tag.id === 'string' ? tag.id.trim() : ''
    const id = rawId && !seenIds.has(rawId) ? rawId : createPlanAssetId('tag')
    seenIds.add(id)

    result.push({
      id,
      label,
      color: normalizeHexColor(rawColor),
    })
  }

  return result
}

//校验并规范化计划图片数组
function validateAndNormalizeImages(rawImages?: PlanImageInput[]): PlanImage[] {
  if (rawImages === undefined) return []
  if (!Array.isArray(rawImages)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '计划图片格式不合法')
  }
  if (rawImages.length > MAX_PLAN_IMAGE_COUNT) {
    throw new PlanRepositoryError('VALIDATION_ERROR', `单条计划最多附带 ${MAX_PLAN_IMAGE_COUNT} 张图片`)
  }

  const seenIds = new Set<string>()
  const seenSrcs = new Set<string>()
  const result: PlanImage[] = []

  for (const image of rawImages) {
    if (!isRecord(image)) {
      throw new PlanRepositoryError('VALIDATION_ERROR', '计划图片条目格式不合法')
    }
    const src = typeof image.src === 'string' ? image.src.trim() : ''
    if (src.startsWith('data:') && src.length > MAX_PLAN_IMAGE_DATA_URL_LENGTH) {
      throw new PlanRepositoryError(
        'VALIDATION_ERROR',
        '单张本地图片 Base64 数据超出存储上限（约 250 KB），请压缩后重试或改用外链',
      )
    }
    if (!isSafePlanImageSrc(src)) {
      throw new PlanRepositoryError(
        'VALIDATION_ERROR',
        '图片地址仅支持 PNG/JPG/WebP/GIF 数据或 http(s) 链接',
      )
    }
    if (seenSrcs.has(src)) continue
    seenSrcs.add(src)

    const rawId = typeof image.id === 'string' ? image.id.trim() : ''
    const id = rawId && !seenIds.has(rawId) ? rawId : createPlanAssetId('img')
    seenIds.add(id)

    result.push({
      id,
      src,
      name: typeof image.name === 'string' ? normalizeImageName(image.name) : '图片附件',
    })
  }

  return result
}

//定义规范化后的计划核心字段结构
interface NormalizedPlanFields {
  title: string
  note: string
  startAt: number
  endAt: number
  status: PersonalPlan['status']
  tags: PlanTag[]
  images: PlanImage[]
  groupId: string | null
  progress: number
  progressManualOverride: boolean
  tasks: PlanTask[]
}

//校验并规范化用户输入计划参数
function validateAndNormalizeInput(input: PersonalPlanInput): NormalizedPlanFields {
  const title = typeof input.title === 'string' ? normalizeTitle(input.title) : ''
  const note = typeof input.note === 'string' ? normalizeNote(input.note) : ''

  if (countCodePoints(title) < 1 || countCodePoints(title) > MAX_PLAN_TITLE_LENGTH) {
    throw new PlanRepositoryError(
      'VALIDATION_ERROR',
      `标题须为 1–${MAX_PLAN_TITLE_LENGTH} 个字符`,
    )
  }
  if (countCodePoints(note) > MAX_PLAN_NOTE_LENGTH) {
    throw new PlanRepositoryError(
      'VALIDATION_ERROR',
      `内容描述不能超过 ${MAX_PLAN_NOTE_LENGTH} 个字符`,
    )
  }
  if (!isValidTimestamp(input.startAt) || !isValidTimestamp(input.endAt)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '开始和结束时间必须为合法时间戳')
  }

  const startAt = floorToFiveMinutes(input.startAt)
  const endAt = floorToFiveMinutes(input.endAt)
  if (!isValidPlanRange(startAt, endAt)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '结束时间必须晚于开始时间')
  }

  if (!isPlanStatus(input.status)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '计划状态不合法')
  }

  const tags = validateAndNormalizeTags(input.tags)
  const images = validateAndNormalizeImages(input.images)
  const groupId =
    typeof input.groupId === 'string' && input.groupId.trim() ? input.groupId.trim() : null

  const normalizedTasks = normalizePlanTaskInputs(input.tasks)
  if (normalizedTasks.error) {
    throw new PlanRepositoryError('VALIDATION_ERROR', normalizedTasks.error)
  }

  const progressManualOverride = input.progressManualOverride === true
  if (
    input.progress !== undefined &&
    (typeof input.progress !== 'number' || !Number.isFinite(input.progress))
  ) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '计划进度必须为 0–100 的数字')
  }
  const fallbackProgress =
    input.progress === undefined &&
    normalizedTasks.tasks.length === 0 &&
    !progressManualOverride &&
    input.status === 'completed'
      ? 100
      : input.progress
  const progress = resolvePlanProgress(
    normalizedTasks.tasks,
    fallbackProgress,
    progressManualOverride,
  )

  return {
    title,
    note,
    startAt,
    endAt,
    status: input.status,
    tags,
    images,
    groupId,
    progress,
    progressManualOverride,
    tasks: normalizedTasks.tasks,
  }
}
//先按 5 分钟向下取整再比对起止先后，确保落盘时间区间与抽屉校验口径一致

//本地存储个人计划仓储实现类
export class LocalPlanRepository implements PlanRepository {
  readonly storageKey: string
  private readonly storageOverride?: Storage
  private cachedRaw: string | null = null
  private cachedPlans: PersonalPlan[] | null = null

  //按归一化邮箱生成独立存储键
  constructor(email: string, options: LocalPlanRepositoryOptions = {}) {
    const normalizedEmail = normalizeEmail(email)
    if (!normalizedEmail) {
      throw new PlanRepositoryError('VALIDATION_ERROR', '初始化个人计划仓储需要有效的用户邮箱')
    }

    this.storageKey = buildScopedStorageKey(PLANS_STORAGE_KEY_PREFIX, normalizedEmail)
    this.storageOverride = options.storage
  }
  //不同邮箱对应不同 storageKey，实现同一浏览器内的多账号计划隔离

  //获取当前生效的存储实例
  private getStorage(): Storage | null {
    return this.storageOverride ?? resolveDefaultStorage()
  }

  //读取、清洗并去重本地计划列表（按 raw 字符串命中缓存，损坏或版本不匹配时抛错防止覆盖历史数据）
  private readPlans(): PersonalPlan[] {
    const storage = this.getStorage()
    if (!storage) return []

    let raw: string | null
    try {
      raw = storage.getItem(this.storageKey)
    } catch {
      throw new PlanRepositoryError(
        'STORAGE_UNAVAILABLE',
        '无法读取个人计划数据，请检查浏览器存储权限',
      )
    }
    if (raw === null) {
      this.cachedRaw = null
      this.cachedPlans = null
      return []
    }
    if (raw === this.cachedRaw && this.cachedPlans !== null) {
      return this.cachedPlans.map(clonePlan)
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new PlanRepositoryError(
        'STORAGE_CORRUPTED',
        '本地计划数据已损坏，为防止覆盖历史记录已暂停写入，请导出备份或手动清理后重试',
      )
    }

    if (!isRecord(parsed) || !Array.isArray(parsed.plans)) {
      throw new PlanRepositoryError(
        'STORAGE_CORRUPTED',
        '本地计划数据结构无效，为防止覆盖历史记录已暂停写入，请导出备份或手动清理后重试',
      )
    }

    if (parsed.version !== PLANS_STORAGE_VERSION) {
      throw new PlanRepositoryError(
        'UNSUPPORTED_VERSION',
        `本地计划数据版本不受支持（当前仅支持 v${PLANS_STORAGE_VERSION}），已暂停写入以保护原数据`,
      )
    }

    const seen = new Set<string>()
    const plans: PersonalPlan[] = []
    for (const item of parsed.plans) {
      const plan = toValidPlan(item)
      if (!plan || seen.has(plan.id)) continue
      seen.add(plan.id)
      plans.push(plan)
    }

    const sorted = sortPlansByStartAt(plans)
    this.cachedRaw = raw
    this.cachedPlans = sorted
    return sorted.map(clonePlan)
  }
  //仅在 storageKey 不存在时返回空数组；遇到损坏 JSON、非法结构或更高版本时抛错拒绝写入覆盖

  //按统一排序将计划列表持久化落盘并更新原始字符串缓存
  private writePlans(plans: PersonalPlan[]): void {
    const storage = this.getStorage()
    if (!storage) {
      throw new PlanRepositoryError('STORAGE_UNAVAILABLE', '当前环境不支持本地存储')
    }

    const sorted = sortPlansByStartAt(plans)
    const payload: StoredPlanPayload = {
      version: PLANS_STORAGE_VERSION,
      plans: sorted,
    }
    const serialized = JSON.stringify(payload)

    try {
      storage.setItem(this.storageKey, serialized)
      this.cachedRaw = serialized
      this.cachedPlans = sorted.map(clonePlan)
    } catch (error: unknown) {
      if (isQuotaExceededError(error)) {
        throw new PlanRepositoryError(
          'STORAGE_QUOTA_EXCEEDED',
          '浏览器本地存储空间已满，请删除部分计划附图或改用外链后重试',
        )
      }
      throw new PlanRepositoryError(
        'STORAGE_UNAVAILABLE',
        '无法保存个人计划，请检查浏览器存储权限或可用空间',
      )
    }
  }

  //列出当前邮箱全部个人计划快照（readPlans 已返回全新隔离对象，无需二次深拷贝）
  async list(): Promise<PersonalPlan[]> {
    return this.readPlans()
  }

  //按唯一标识查找单条个人计划
  async get(id: string): Promise<PersonalPlan | null> {
    return this.readPlans().find((plan) => plan.id === id) ?? null
  }

  //校验并新建一条个人计划
  async create(input: PersonalPlanInput): Promise<PersonalPlan> {
    const normalized = validateAndNormalizeInput(input)
    const now = Date.now()
    const created: PersonalPlan = {
      id: createPlanId(),
      ...normalized,
      source: 'personal',
      createdAt: now,
      updatedAt: now,
    }

    const plans = this.readPlans()
    this.writePlans([...plans, created])
    return clonePlan(created)
  }

  //合并补丁字段并更新指定计划
  async update(id: string, patch: Partial<PersonalPlanInput>): Promise<PersonalPlan> {
    const plans = this.readPlans()
    const index = plans.findIndex((plan) => plan.id === id)
    const current = index >= 0 ? plans[index] : undefined

    if (!current) {
      throw new PlanRepositoryError('NOT_FOUND', '计划不存在')
    }

    const effectiveTasks = patch.tasks !== undefined ? patch.tasks : current.tasks
    const effectiveManualOverride =
      patch.progressManualOverride !== undefined
        ? patch.progressManualOverride
        : current.progressManualOverride
    let nextProgress = patch.progress !== undefined ? patch.progress : current.progress
    //无任务且未人工覆盖时，仅传 status 更新需同步联动进度（完成 -> 100，其余 -> 0）
    if (
      patch.status !== undefined &&
      patch.progress === undefined &&
      patch.progressManualOverride === undefined &&
      (!effectiveTasks || effectiveTasks.length === 0) &&
      !effectiveManualOverride
    ) {
      if (patch.status === 'completed') {
        nextProgress = 100
      } else if (current.status === 'completed') {
        nextProgress = 0
      }
    }

    const merged = validateAndNormalizeInput({
      title: patch.title !== undefined ? patch.title : current.title,
      note: patch.note !== undefined ? patch.note : current.note,
      startAt: patch.startAt !== undefined ? patch.startAt : current.startAt,
      endAt: patch.endAt !== undefined ? patch.endAt : current.endAt,
      status: patch.status !== undefined ? patch.status : current.status,
      tags: patch.tags !== undefined ? patch.tags : current.tags,
      images: patch.images !== undefined ? patch.images : current.images,
      groupId: patch.groupId !== undefined ? patch.groupId : (current.groupId ?? null),
      progress: nextProgress,
      progressManualOverride: effectiveManualOverride,
      tasks: effectiveTasks,
    })

    const updated: PersonalPlan = {
      ...current,
      ...merged,
      source: 'personal',
      updatedAt: Date.now(),
    }

    const nextPlans = [...plans]
    nextPlans[index] = updated
    this.writePlans(nextPlans)
    return clonePlan(updated)
  }
  //合并后整体走一遍校验，防止单独修改 startAt 或 endAt 后出现时间倒挂

  //硬删除指定标识的个人计划
  async remove(id: string): Promise<void> {
    const plans = this.readPlans()
    const nextPlans = plans.filter((plan) => plan.id !== id)

    if (nextPlans.length === plans.length) {
      throw new PlanRepositoryError('NOT_FOUND', '计划不存在')
    }

    this.writePlans(nextPlans)
  }

  //删除计划组时把该组下所有计划移至“未分组”（groupId 置 null），不删除计划本身
  async clearGroupReferences(groupId: string): Promise<PersonalPlan[]> {
    const normalizedGroupId = groupId.trim()
    const plans = this.readPlans()
    if (!normalizedGroupId) {
      return plans
    }

    let changed = false
    const now = Date.now()
    const nextPlans = plans.map((plan) => {
      if (plan.groupId !== normalizedGroupId) return plan
      changed = true
      return {
        ...plan,
        groupId: null,
        updatedAt: now,
      }
    })

    if (changed) {
      this.writePlans(nextPlans)
    }

    return nextPlans
  }
}
