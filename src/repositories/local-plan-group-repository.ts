//按邮箱隔离的本地个人计划组仓储实现
//二期改用后端计划组接口后可删除本文件。

import {
  MAX_PLAN_GROUP_COUNT,
  MAX_PLAN_GROUP_NAME_LENGTH,
  type PlanGroup,
  type PlanGroupInput,
} from '@/types/TodoConstant'
import { countCodePoints, normalizeEmail } from '@/utils/account-rules'
import { createPlanAssetId, isRecord, normalizeTitle, sortPlanGroups } from '@/utils/plan'
import {
  buildScopedStorageKey,
  isQuotaExceededError,
  resolveDefaultStorage,
} from '@/utils/storage'
import { PlanGroupRepositoryError, type PlanGroupRepository } from './plan-repository'

//定义本地存储键前缀、版本号与持久化载荷结构
export const PLAN_GROUPS_STORAGE_KEY_PREFIX = 'photstatt.phase1.plan-groups.v1.'
export const PLAN_GROUPS_STORAGE_VERSION = 1

interface StoredPlanGroupPayload {
  version: number
  groups: PlanGroup[]
}

export interface LocalPlanGroupRepositoryOptions {
  storage?: Storage
}

//深拷贝计划组对象防止调用方外部篡改
function cloneGroup(group: PlanGroup): PlanGroup {
  return { ...group }
}

//按 order 与创建时间排序并重排为连续 0..N-1 索引
function sortAndNormalizeOrders(groups: readonly PlanGroup[]): PlanGroup[] {
  return sortPlanGroups(groups).map((group, index) => ({
    ...group,
    order: index,
  }))
}
//每次落盘重排索引，保证删除或拖拽后排序值始终紧凑无空洞

//校验并提取单条本地存储计划组记录
function toValidGroup(value: unknown, fallbackOrder: number): PlanGroup | null {
  if (!isRecord(value)) return null

  const id = typeof value.id === 'string' ? value.id.trim() : ''
  const name = typeof value.name === 'string' ? normalizeTitle(value.name) : ''
  const order =
    typeof value.order === 'number' && Number.isFinite(value.order) ? value.order : fallbackOrder
  const createdAt = value.createdAt
  const updatedAt = value.updatedAt

  if (
    !id ||
    countCodePoints(name) < 1 ||
    countCodePoints(name) > MAX_PLAN_GROUP_NAME_LENGTH ||
    typeof createdAt !== 'number' ||
    !Number.isFinite(createdAt) ||
    typeof updatedAt !== 'number' ||
    !Number.isFinite(updatedAt)
  ) {
    return null
  }

  return {
    id,
    name,
    order,
    createdAt,
    updatedAt,
  }
}
//单条损坏记录返回 null 被丢弃，防止局部脏数据阻塞整份列表读取

//本地存储个人计划组仓储实现类
export class LocalPlanGroupRepository implements PlanGroupRepository {
  readonly storageKey: string
  private readonly storageOverride?: Storage

  //按归一化邮箱生成独立存储键
  constructor(email: string, options: LocalPlanGroupRepositoryOptions = {}) {
    const normalizedEmail = normalizeEmail(email)
    if (!normalizedEmail) {
      throw new PlanGroupRepositoryError('VALIDATION_ERROR', '初始化计划组仓储需要有效的用户邮箱')
    }
    this.storageKey = buildScopedStorageKey(PLAN_GROUPS_STORAGE_KEY_PREFIX, normalizedEmail)
    this.storageOverride = options.storage
  }
  //不同邮箱对应独立 storageKey，实现同一浏览器内多账号计划组隔离

  //获取当前生效的存储实例
  private getStorage(): Storage | null {
    return this.storageOverride ?? resolveDefaultStorage()
  }

  //读取、校验并按 id 与大小写无关名称去重本地计划组列表
  private readGroups(): PlanGroup[] {
    const storage = this.getStorage()
    if (!storage) return []

    let raw: string | null
    try {
      raw = storage.getItem(this.storageKey)
    } catch {
      return []
    }
    if (!raw) return []

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return []
    }

    if (
      !isRecord(parsed) ||
      parsed.version !== PLAN_GROUPS_STORAGE_VERSION ||
      !Array.isArray(parsed.groups)
    ) {
      return []
    }

    const seenIds = new Set<string>()
    const seenNames = new Set<string>()
    const groups: PlanGroup[] = []

    for (let i = 0; i < parsed.groups.length; i += 1) {
      const group = toValidGroup(parsed.groups[i], i)
      if (!group) continue
      const nameKey = group.name.toLowerCase()
      if (seenIds.has(group.id) || seenNames.has(nameKey)) continue
      seenIds.add(group.id)
      seenNames.add(nameKey)
      groups.push(group)
    }

    return sortAndNormalizeOrders(groups)
  }
  //JSON 损坏或版本号不匹配时安全回退空数组，避免白屏

  //排序并持久化个人计划组列表
  private writeGroups(groups: readonly PlanGroup[]): PlanGroup[] {
    const storage = this.getStorage()
    if (!storage) {
      throw new PlanGroupRepositoryError('STORAGE_UNAVAILABLE', '当前环境不支持本地存储')
    }

    const normalized = sortAndNormalizeOrders(groups)
    const payload: StoredPlanGroupPayload = {
      version: PLAN_GROUPS_STORAGE_VERSION,
      groups: normalized,
    }

    try {
      storage.setItem(this.storageKey, JSON.stringify(payload))
    } catch (error: unknown) {
      if (isQuotaExceededError(error)) {
        throw new PlanGroupRepositoryError(
          'STORAGE_QUOTA_EXCEEDED',
          '浏览器本地存储空间已满，无法保存个人计划组，请清理部分附图后重试',
        )
      }
      throw new PlanGroupRepositoryError(
        'STORAGE_UNAVAILABLE',
        '无法保存个人计划组，请检查浏览器存储权限或可用空间',
      )
    }

    return normalized
  }

  //列出当前邮箱全部自建计划组快照
  async list(): Promise<PlanGroup[]> {
    return this.readGroups().map(cloneGroup)
  }

  //校验长度、数量上限与唯一性后新建自建计划组
  async create(input: PlanGroupInput): Promise<PlanGroup> {
    const name = normalizeTitle(input.name)
    const len = countCodePoints(name)
    if (len < 1 || len > MAX_PLAN_GROUP_NAME_LENGTH) {
      throw new PlanGroupRepositoryError(
        'VALIDATION_ERROR',
        `计划组名称须为 1–${MAX_PLAN_GROUP_NAME_LENGTH} 个字符`,
      )
    }

    const existing = this.readGroups()
    if (existing.length >= MAX_PLAN_GROUP_COUNT) {
      throw new PlanGroupRepositoryError(
        'VALIDATION_ERROR',
        `最多创建 ${MAX_PLAN_GROUP_COUNT} 个个人计划组`,
      )
    }

    const nameKey = name.toLowerCase()
    if (existing.some((group) => group.name.toLowerCase() === nameKey)) {
      throw new PlanGroupRepositoryError('DUPLICATE_NAME', `计划组「${name}」已存在`)
    }

    const now = Date.now()
    const created: PlanGroup = {
      id: createPlanAssetId('group'),
      name,
      order:
        typeof input.order === 'number' && Number.isFinite(input.order)
          ? input.order
          : existing.length,
      createdAt: now,
      updatedAt: now,
    }

    const saved = this.writeGroups([...existing, created])
    const matched = saved.find((group) => group.id === created.id) ?? created
    return cloneGroup(matched)
  }

  //更新指定计划组的名称或排序值
  async update(id: string, patch: Partial<PlanGroupInput>): Promise<PlanGroup> {
    const existing = this.readGroups()
    const index = existing.findIndex((group) => group.id === id)
    const current = index >= 0 ? existing[index] : undefined
    if (!current) {
      throw new PlanGroupRepositoryError('NOT_FOUND', '计划组不存在')
    }

    const nextName = patch.name !== undefined ? normalizeTitle(patch.name) : current.name
    const len = countCodePoints(nextName)
    if (len < 1 || len > MAX_PLAN_GROUP_NAME_LENGTH) {
      throw new PlanGroupRepositoryError(
        'VALIDATION_ERROR',
        `计划组名称须为 1–${MAX_PLAN_GROUP_NAME_LENGTH} 个字符`,
      )
    }

    const nameKey = nextName.toLowerCase()
    if (existing.some((group) => group.id !== id && group.name.toLowerCase() === nameKey)) {
      throw new PlanGroupRepositoryError('DUPLICATE_NAME', `计划组「${nextName}」已存在`)
    }

    const updated: PlanGroup = {
      ...current,
      name: nextName,
      updatedAt: Date.now(),
    }

    const nextGroups = [...existing]
    if (
      patch.order !== undefined &&
      typeof patch.order === 'number' &&
      Number.isFinite(patch.order)
    ) {
      const targetIndex = Math.max(0, Math.min(existing.length - 1, Math.trunc(patch.order)))
      nextGroups.splice(index, 1)
      nextGroups.splice(targetIndex, 0, updated)
      const reindexed = nextGroups.map((group, order) => ({ ...group, order }))
      const saved = this.writeGroups(reindexed)
      const matched = saved.find((group) => group.id === id) ?? updated
      return cloneGroup(matched)
    }

    nextGroups[index] = updated
    const saved = this.writeGroups(nextGroups)
    const matched = saved.find((group) => group.id === id) ?? updated
    return cloneGroup(matched)
  }

  //按目标标识顺序批量重排计划组并落盘（仅顺序发生变化的项更新 updatedAt）
  async reorder(orderedIds: readonly string[]): Promise<PlanGroup[]> {
    const existing = this.readGroups()
    const map = new Map(existing.map((group) => [group.id, group]))
    const nextGroups: PlanGroup[] = []
    const used = new Set<string>()
    const now = Date.now()
    let changed = false

    for (const id of orderedIds) {
      const found = map.get(id)
      if (!found || used.has(id)) continue
      used.add(id)
      const nextOrder = nextGroups.length
      if (found.order !== nextOrder) {
        changed = true
        nextGroups.push({ ...found, order: nextOrder, updatedAt: now })
      } else {
        nextGroups.push({ ...found })
      }
    }

    //未出现在 orderedIds 中的现有计划组按原顺序追加到末尾，防止意外丢组
    for (const group of existing) {
      if (used.has(group.id)) continue
      const nextOrder = nextGroups.length
      if (group.order !== nextOrder) {
        changed = true
        nextGroups.push({ ...group, order: nextOrder, updatedAt: now })
      } else {
        nextGroups.push({ ...group })
      }
    }

    if (!changed) {
      return existing.map(cloneGroup)
    }

    return this.writeGroups(nextGroups).map(cloneGroup)
  }
  //未列入 orderedIds 的组追加到末尾，防止并发新增组在重排时意外丢失

  //删除指定标识的自建计划组
  async remove(id: string): Promise<void> {
    const existing = this.readGroups()
    const nextGroups = existing.filter((group) => group.id !== id)
    if (nextGroups.length === existing.length) {
      throw new PlanGroupRepositoryError('NOT_FOUND', '计划组不存在')
    }
    this.writeGroups(nextGroups)
  }
}
