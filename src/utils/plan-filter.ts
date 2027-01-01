//个人计划多维筛选、虚拟项目计划组聚合与本地分组偏好工具
//二期后端检索继续沿用此筛选口径；虚拟项目计划组不落库，折叠与排序偏好仅存于本人本地。

import {
  PLAN_SOURCES,
  UNGROUPED_PLAN_GROUP_ID,
  VIRTUAL_PROJECT_GROUP_PREFIX,
  type AssignedProjectPlan,
  type PersonalWorkspacePlan,
  type PlanGroup,
  type PlanSource,
  type PlanStatus,
  type PlanTag,
} from '@/types/TodoConstant'
import { normalizeEmail } from './account-rules'
import { isPlanStatus, isRecord, sortPlanGroups, tagKey } from './plan'
import { buildScopedStorageKey, resolveDefaultStorage, resolveSessionStorage } from './storage'
import { tokenizeKeyword } from './text'
import { getLocalDateRange, isValidTimestamp, overlapsTimeRange } from './time'

//定义分组偏好与筛选状态本地存储键、版本号与分桶数据结构
export const GROUP_PREFS_STORAGE_KEY_PREFIX = 'photstatt.phase1.group-prefs.v1.'
export const GROUP_PREFS_STORAGE_VERSION = 1
export const WORKSPACE_FILTER_STORAGE_KEY_PREFIX = 'photstatt.phase1.workspace-filter.v1.'
export const WORKSPACE_FILTER_STORAGE_VERSION = 1

export interface WorkspaceFilterState {
  keyword: string
  date: number | null
  tag: string | null
  groupId: string | null
  source: 'all' | PlanSource
  status: 'all' | PlanStatus
}

export const DEFAULT_WORKSPACE_FILTER_STATE: Readonly<WorkspaceFilterState> = Object.freeze({
  keyword: '',
  date: null,
  tag: null,
  groupId: null,
  source: 'all',
  status: 'all',
})

interface StoredWorkspaceFilterPayload extends WorkspaceFilterState {
  version: number
}

export type WorkspaceGroupKind = 'personal' | 'ungrouped' | 'project'

export interface WorkspaceGroupBucket {
  id: string
  kind: WorkspaceGroupKind
  label: string
  subtitle?: string
  readOnly: boolean
  plans: PersonalWorkspacePlan[]
}

export interface GroupViewPreferences {
  collapsedIds: string[]
  virtualGroupOrder: string[]
}

interface StoredGroupPrefsPayload {
  version: number
  collapsedIds: string[]
  virtualGroupOrder: string[]
}

export interface BuildWorkspaceGroupBucketsOptions {
  includeEmptyPersonalGroups?: boolean
  virtualGroupOrder?: readonly string[]
}

//清洗字符串偏好数组（过滤空串并去重）
function sanitizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
  }
  return result
}
//自动过滤空串并去重，防止手工修改 localStorage 引入脏偏好项

//拼装当前账号的分组视图偏好存储键
export function buildGroupPrefsStorageKey(email: string): string {
  return buildScopedStorageKey(GROUP_PREFS_STORAGE_KEY_PREFIX, email)
}

//读取当前账号的分组折叠与虚拟项目计划组排序偏好
export function readGroupViewPreferences(
  email: string,
  storageOverride?: Storage,
): GroupViewPreferences {
  const normalizedEmail = normalizeEmail(email)
  const storage = storageOverride ?? resolveDefaultStorage()
  if (!normalizedEmail || !storage) {
    return { collapsedIds: [], virtualGroupOrder: [] }
  }

  try {
    const raw = storage.getItem(buildGroupPrefsStorageKey(normalizedEmail))
    if (!raw) return { collapsedIds: [], virtualGroupOrder: [] }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.version !== GROUP_PREFS_STORAGE_VERSION) {
      return { collapsedIds: [], virtualGroupOrder: [] }
    }
    return {
      collapsedIds: sanitizeStringList(parsed.collapsedIds),
      virtualGroupOrder: sanitizeStringList(parsed.virtualGroupOrder),
    }
  } catch {
    return { collapsedIds: [], virtualGroupOrder: [] }
  }
}
//损坏或版本不匹配时回退默认空偏好，不影响正常展示

//持久化当前账号的分组折叠与虚拟组排序偏好
export function writeGroupViewPreferences(
  email: string,
  prefs: GroupViewPreferences,
  storageOverride?: Storage,
): void {
  const normalizedEmail = normalizeEmail(email)
  const storage = storageOverride ?? resolveDefaultStorage()
  if (!normalizedEmail || !storage) return

  const payload: StoredGroupPrefsPayload = {
    version: GROUP_PREFS_STORAGE_VERSION,
    collapsedIds: sanitizeStringList(prefs.collapsedIds),
    virtualGroupOrder: sanitizeStringList(prefs.virtualGroupOrder),
  }

  try {
    storage.setItem(buildGroupPrefsStorageKey(normalizedEmail), JSON.stringify(payload))
  } catch {
    //本地偏好写入失败不影响核心业务读写
  }
}

//生成虚拟项目计划组的稳定标识与展示名称（不落库）
export function resolveVirtualProjectGroupId(plan: AssignedProjectPlan): string {
  const projectKey = plan.projectId.trim() || plan.projectName.trim() || 'project'
  const subKey = plan.subProjectId.trim() || plan.subProjectName.trim()
  return subKey
    ? `${VIRTUAL_PROJECT_GROUP_PREFIX}${projectKey}:${subKey}`
    : `${VIRTUAL_PROJECT_GROUP_PREFIX}${projectKey}`
}

export function formatVirtualProjectGroupLabel(plan: AssignedProjectPlan): string {
  const projectName = plan.projectName.trim() || '未命名项目'
  const subName = plan.subProjectName.trim()
  return subName ? `${projectName} / ${subName}` : projectName
}

//判定单条计划在个人工作区中是否可见（排除已归档项目下的项目计划，PRD 6.5 US-ME-03）
export function isVisibleWorkspacePlan(plan: {
  source?: PlanSource
  projectArchived?: boolean
}): boolean {
  return !(plan.source === 'project' && plan.projectArchived === true)
}

//过滤掉已归档项目下的项目计划（PRD 6.5 US-ME-03）
export function filterVisibleWorkspacePlans<T extends PersonalWorkspacePlan>(
  plans: readonly T[],
): T[] {
  return plans.filter((plan) => isVisibleWorkspacePlan(plan))
}

//解析单条计划归属的展示分组标识
export function resolvePlanGroupBucketId(
  plan: PersonalWorkspacePlan,
  validPersonalGroupIds: ReadonlySet<string>,
): string {
  if (plan.source === 'project') {
    return resolveVirtualProjectGroupId(plan)
  }
  const groupId = plan.groupId?.trim() ?? ''
  if (groupId && validPersonalGroupIds.has(groupId)) {
    return groupId
  }
  return UNGROUPED_PLAN_GROUP_ID
}

//按“自建计划组 -> 未分组 -> 虚拟项目计划组（按本人排序偏好）”构造展示分桶
export function buildWorkspaceGroupBuckets(
  plans: readonly PersonalWorkspacePlan[],
  personalGroups: readonly PlanGroup[],
  options: BuildWorkspaceGroupBucketsOptions = {},
): WorkspaceGroupBucket[] {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const orderedPersonalGroups = sortPlanGroups(personalGroups)
  const validPersonalGroupIds = new Set(orderedPersonalGroups.map((group) => group.id))

  const personalPlanBuckets = new Map<string, PersonalWorkspacePlan[]>()
  for (const group of orderedPersonalGroups) {
    personalPlanBuckets.set(group.id, [])
  }

  const ungroupedPlans: PersonalWorkspacePlan[] = []
  const virtualBuckets = new Map<string, WorkspaceGroupBucket>()

  for (const plan of visiblePlans) {
    if (plan.source === 'project') {
      const bucketId = resolveVirtualProjectGroupId(plan)
      let bucket = virtualBuckets.get(bucketId)
      if (!bucket) {
        bucket = {
          id: bucketId,
          kind: 'project',
          label: formatVirtualProjectGroupLabel(plan),
          subtitle: '项目计划组 · 只读聚合',
          readOnly: true,
          plans: [],
        }
        virtualBuckets.set(bucketId, bucket)
      }
      bucket.plans.push(plan)
      continue
    }

    const bucketId = resolvePlanGroupBucketId(plan, validPersonalGroupIds)
    if (bucketId === UNGROUPED_PLAN_GROUP_ID) {
      ungroupedPlans.push(plan)
    } else {
      personalPlanBuckets.get(bucketId)?.push(plan)
    }
  }

  const buckets: WorkspaceGroupBucket[] = []

  for (const group of orderedPersonalGroups) {
    const groupPlans = personalPlanBuckets.get(group.id) ?? []
    if (groupPlans.length > 0 || options.includeEmptyPersonalGroups) {
      buckets.push({
        id: group.id,
        kind: 'personal',
        label: group.name,
        readOnly: false,
        plans: groupPlans,
      })
    }
  }

  if (ungroupedPlans.length > 0) {
    buckets.push({
      id: UNGROUPED_PLAN_GROUP_ID,
      kind: 'ungrouped',
      label: '未分组',
      readOnly: false,
      plans: ungroupedPlans,
    })
  }

  const orderIndex = new Map<string, number>()
  for (let i = 0; i < (options.virtualGroupOrder?.length ?? 0); i += 1) {
    orderIndex.set(options.virtualGroupOrder![i]!, i)
  }

  const sortedVirtual = [...virtualBuckets.values()].sort((a, b) => {
    const idxA = orderIndex.get(a.id)
    const idxB = orderIndex.get(b.id)
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB
    if (idxA !== undefined) return -1
    if (idxB !== undefined) return 1
    return a.label.localeCompare(b.label, 'zh-CN')
  })

  buckets.push(...sortedVirtual)
  return buckets
}
//虚拟项目计划组始终标记 readOnly: true，仅保存本人偏好且不反向写入项目数据

//定义列表/日历/甘特图共享的筛选条件结构
export interface PlanFilterCriteria {
  keyword?: string
  date?: number | null
  tag?: string | null
  groupId?: string | null
  source?: 'all' | PlanSource | null
  status?: 'all' | PlanStatus | null
}

const VALID_SOURCES: ReadonlySet<string> = new Set(PLAN_SOURCES)

interface LocalDateRange {
  dayStart: number
  nextDayStart: number
}

//规范化待筛选的标签名称
function normalizeTagFilter(tag?: string | null): string {
  return typeof tag === 'string' ? tagKey(tag) : ''
}

function normalizeGroupFilter(groupId?: string | null): string {
  return typeof groupId === 'string' ? groupId.trim() : ''
}

function normalizeSourceFilter(source?: 'all' | PlanSource | null): PlanSource | null {
  return typeof source === 'string' && VALID_SOURCES.has(source) ? (source as PlanSource) : null
}

function normalizeStatusFilter(status?: 'all' | PlanStatus | null): PlanStatus | null {
  return isPlanStatus(status) ? status : null
}

//判断是否存在已生效的筛选条件
export function hasActivePlanFilter(criteria: PlanFilterCriteria): boolean {
  const hasKeyword = tokenizeKeyword(criteria.keyword).length > 0
  const hasDate = isValidTimestamp(criteria.date)
  const hasTag = normalizeTagFilter(criteria.tag).length > 0
  const hasGroup = normalizeGroupFilter(criteria.groupId).length > 0
  const hasSource = normalizeSourceFilter(criteria.source) !== null
  const hasStatus = normalizeStatusFilter(criteria.status) !== null
  return hasKeyword || hasDate || hasTag || hasGroup || hasSource || hasStatus
}

//拼接待检索的计划文本内容
function buildPlanSearchHaystack(
  plan: Pick<PersonalWorkspacePlan, 'title' | 'note'> & {
    tags?: readonly PlanTag[]
    projectName?: string
    subProjectName?: string
  },
): string {
  const tagText = Array.isArray(plan.tags) ? plan.tags.map((tag) => tag.label).join('\n') : ''
  const projectText = [plan.projectName ?? '', plan.subProjectName ?? ''].filter(Boolean).join('\n')
  return `${plan.title}\n${plan.note}\n${tagText}\n${projectText}`.toLowerCase()
}
//用换行拼接各字段，避免跨字段边界把标题末尾和备注/标签开头拼成误匹配词

//按预拆分的关键词数组执行匹配
function matchesPlanTokens(
  plan: Pick<PersonalWorkspacePlan, 'title' | 'note'> & {
    tags?: readonly PlanTag[]
    projectName?: string
    subProjectName?: string
  },
  tokens: readonly string[],
): boolean {
  if (tokens.length === 0) return true
  const haystack = buildPlanSearchHaystack(plan)
  return tokens.every((token) => haystack.includes(token))
}

//按已规范化的标签键执行匹配
function matchesNormalizedTag(
  plan: { tags?: readonly PlanTag[] },
  normalizedTarget: string,
): boolean {
  if (!normalizedTarget) return true
  if (!Array.isArray(plan.tags) || plan.tags.length === 0) return false
  return plan.tags.some((tag) => tagKey(tag.label) === normalizedTarget)
}

//按预计算的本地日期半开区间判断时间重叠
function overlapsDateRange(
  plan: Pick<PersonalWorkspacePlan, 'startAt' | 'endAt'>,
  range: LocalDateRange,
): boolean {
  return overlapsTimeRange(plan.startAt, plan.endAt, range.dayStart, range.nextDayStart)
}

//校验计划是否命中全部关键词
export function matchesPlanKeyword(
  plan: Pick<PersonalWorkspacePlan, 'title' | 'note'> & { tags?: readonly PlanTag[] },
  keyword?: string,
): boolean {
  return matchesPlanTokens(plan, tokenizeKeyword(keyword))
}

//校验计划是否包含指定标签
export function matchesPlanTag(
  plan: { tags?: readonly PlanTag[] },
  tagLabel?: string | null,
): boolean {
  return matchesNormalizedTag(plan, normalizeTagFilter(tagLabel))
}

//判断计划在指定本地日期内是否处于有效时段
export function isPlanActiveOnDate(
  plan: Pick<PersonalWorkspacePlan, 'startAt' | 'endAt'>,
  dateTimestamp: number,
): boolean {
  if (!isValidTimestamp(dateTimestamp)) return true
  return overlapsDateRange(plan, getLocalDateRange(dateTimestamp))
}
//采用半开区间 [dayStart, nextDayStart) 重叠判定，跨天计划可命中，零点刚结束的不误算

//组合筛选个人工作区计划列表（自动隐藏已归档项目下的项目计划）
export function filterPlans<T extends PersonalWorkspacePlan>(
  plans: readonly T[],
  criteria: PlanFilterCriteria,
  validPersonalGroupIds?: ReadonlySet<string>,
): T[] {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const tokens = tokenizeKeyword(criteria.keyword)
  const dateRange = isValidTimestamp(criteria.date) ? getLocalDateRange(criteria.date) : null
  const normalizedTag = normalizeTagFilter(criteria.tag)
  const normalizedGroup = normalizeGroupFilter(criteria.groupId)
  const normalizedSource = normalizeSourceFilter(criteria.source)
  const normalizedStatus = normalizeStatusFilter(criteria.status)

  if (
    tokens.length === 0 &&
    !dateRange &&
    !normalizedTag &&
    !normalizedGroup &&
    !normalizedSource &&
    !normalizedStatus
  ) {
    return [...visiblePlans]
  }

  //仅在启用分组筛选时才惰性构建有效自建计划组集合，减少无谓遍历
  const groupIdSet = normalizedGroup
    ? (validPersonalGroupIds ??
      new Set(
        visiblePlans
          .filter(
            (plan): plan is Extract<T, { source: 'personal' }> => plan.source === 'personal',
          )
          .map((plan) => (typeof plan.groupId === 'string' ? plan.groupId.trim() : ''))
          .filter((id) => id.length > 0),
      ))
    : null

  return visiblePlans.filter((plan) => {
    if (normalizedSource && plan.source !== normalizedSource) return false
    if (normalizedStatus && plan.status !== normalizedStatus) return false
    if (
      normalizedGroup &&
      groupIdSet &&
      resolvePlanGroupBucketId(plan, groupIdSet) !== normalizedGroup
    ) {
      return false
    }
    if (dateRange && !overlapsDateRange(plan, dateRange)) return false
    if (!matchesNormalizedTag(plan, normalizedTag)) return false
    if (!matchesPlanTokens(plan, tokens)) return false
    return true
  })
}
//始终返回新数组且保持原列表排序，不修改调用方传入数据

//规范化会话筛选状态对象，拦截损坏字段与非法枚举值
function sanitizeWorkspaceFilterState(value: unknown): WorkspaceFilterState {
  if (!isRecord(value)) {
    return { ...DEFAULT_WORKSPACE_FILTER_STATE }
  }
  const keyword = typeof value.keyword === 'string' ? value.keyword : ''
  const date = isValidTimestamp(value.date) ? value.date : null
  const normalizedTag = typeof value.tag === 'string' ? tagKey(value.tag) : ''
  const tag = normalizedTag || null
  const normalizedGroupId = typeof value.groupId === 'string' ? value.groupId.trim() : ''
  const groupId = normalizedGroupId || null
  const source: 'all' | PlanSource =
    value.source === 'personal' || value.source === 'project' ? value.source : 'all'
  const status: 'all' | PlanStatus = isPlanStatus(value.status) ? value.status : 'all'

  return {
    keyword,
    date,
    tag,
    groupId,
    source,
    status,
  }
}

//拼装当前账号的会话筛选状态存储键
export function buildWorkspaceFilterStorageKey(email: string): string {
  return buildScopedStorageKey(WORKSPACE_FILTER_STORAGE_KEY_PREFIX, email)
}

//从 sessionStorage 读取当前账号的筛选状态，损坏或版本不匹配时回退默认值
export function readWorkspaceFilterState(
  email: string,
  storageOverride?: Storage,
): WorkspaceFilterState {
  const normalizedEmail = normalizeEmail(email)
  const storage = storageOverride ?? resolveSessionStorage()
  if (!normalizedEmail || !storage) {
    return { ...DEFAULT_WORKSPACE_FILTER_STATE }
  }

  try {
    const raw = storage.getItem(buildWorkspaceFilterStorageKey(normalizedEmail))
    if (!raw) return { ...DEFAULT_WORKSPACE_FILTER_STATE }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.version !== WORKSPACE_FILTER_STORAGE_VERSION) {
      return { ...DEFAULT_WORKSPACE_FILTER_STATE }
    }
    return sanitizeWorkspaceFilterState(parsed)
  } catch {
    return { ...DEFAULT_WORKSPACE_FILTER_STATE }
  }
}
//会话筛选仅在本标签页生命周期内保留，损坏数据时静默回退默认空筛选

//写入当前账号的会话筛选状态；全默认时主动移除存储键保持整洁
export function writeWorkspaceFilterState(
  email: string,
  state: WorkspaceFilterState,
  storageOverride?: Storage,
): void {
  const normalizedEmail = normalizeEmail(email)
  const storage = storageOverride ?? resolveSessionStorage()
  if (!normalizedEmail || !storage) return

  const sanitized = sanitizeWorkspaceFilterState(state)
  const key = buildWorkspaceFilterStorageKey(normalizedEmail)
  try {
    if (!hasActivePlanFilter(sanitized)) {
      storage.removeItem(key)
      return
    }
    const payload: StoredWorkspaceFilterPayload = {
      version: WORKSPACE_FILTER_STORAGE_VERSION,
      ...sanitized,
    }
    storage.setItem(key, JSON.stringify(payload))
  } catch {
    //会话筛选写入失败不影响正常检索交互
  }
}

//清除指定账号在 sessionStorage 中保存的筛选状态
export function clearWorkspaceFilterState(email: string, storageOverride?: Storage): void {
  const normalizedEmail = normalizeEmail(email)
  const storage = storageOverride ?? resolveSessionStorage()
  if (!normalizedEmail || !storage) return

  try {
    storage.removeItem(buildWorkspaceFilterStorageKey(normalizedEmail))
  } catch {
    //忽略受限环境移除失败
  }
}
