//个人计划状态、来源、计划组、任务、标签、图片与项目计划视图模型类型定义
//二期直接复用本文件类型。

//个人计划四态常量
export const PLAN_STATUSES = [
  'not_started',
  'in_progress',
  'completed',
  'cancelled',
] as const

//推导个人计划状态联合类型
export type PlanStatus = (typeof PLAN_STATUSES)[number]
//用数组下标推导联合类型，增删状态只需改一处

//计划状态中文展示映射
export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  not_started: '未开始',
  in_progress: '进行中',
  completed: '已完成',
  cancelled: '已取消',
}

//计划四态对应的标签语义配色
export type PlanStatusTagType = 'default' | 'info' | 'success' | 'warning'

export const PLAN_STATUS_TAG_TYPES: Record<PlanStatus, PlanStatusTagType> = {
  not_started: 'default',
  in_progress: 'info',
  completed: 'success',
  cancelled: 'warning',
}

//个人计划来源常量与标签（二期聚合项目计划时共用）
export const PLAN_SOURCES = ['personal', 'project'] as const
export type PlanSource = (typeof PLAN_SOURCES)[number]

export const PLAN_SOURCE_LABELS: Record<PlanSource, string> = {
  personal: '个人自建',
  project: '项目分配',
}

//计划任务三态常量与标签
export const PLAN_TASK_STATUSES = ['todo', 'in_progress', 'completed'] as const
export type PlanTaskStatus = (typeof PLAN_TASK_STATUSES)[number]

export const PLAN_TASK_STATUS_LABELS: Record<PlanTaskStatus, string> = {
  todo: '待办',
  in_progress: '进行中',
  completed: '已完成',
}

export const PLAN_TASK_STATUS_TAG_TYPES: Record<PlanTaskStatus, PlanStatusTagType> = {
  todo: 'default',
  in_progress: 'info',
  completed: 'success',
}

//个人计划组、任务、标题、备注、标签与图片的数量、长度及默认色常量
export const MAX_PLAN_TITLE_LENGTH = 200
export const MAX_PLAN_NOTE_LENGTH = 2000
export const MAX_PLAN_TAG_COUNT = 8
export const MAX_PLAN_TAG_LABEL_LENGTH = 20
export const MAX_PLAN_IMAGE_COUNT = 4
export const MAX_PLAN_IMAGE_NAME_LENGTH = 120
export const MAX_PLAN_GROUP_COUNT = 30
export const MAX_PLAN_GROUP_NAME_LENGTH = 40
export const MAX_PLAN_TASK_COUNT = 50
export const MAX_PLAN_TASK_TITLE_LENGTH = 120
export const DEFAULT_PLAN_TAG_COLOR = '#2C64B8'

//未分组计划的筛选与展示占位标识（不落库）
export const UNGROUPED_PLAN_GROUP_ID = '__ungrouped__'
export const VIRTUAL_PROJECT_GROUP_PREFIX = '__project__:'

//自定义标签预设精选色板
export const PLAN_TAG_COLOR_SWATCHES: readonly string[] = [
  '#DC2626',
  '#EA580C',
  '#D97706',
  '#16A34A',
  '#0D9488',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#64748B',
]

//快捷预设标签类型与四象限预设
export interface PlanTagPreset {
  label: string
  color: string
}

export const PRESET_PLAN_TAGS: readonly PlanTagPreset[] = [
  { label: '重要且紧急', color: '#DC2626' },
  { label: '重要不紧急', color: '#2563EB' },
  { label: '紧急但不重要', color: '#D97706' },
  { label: '不重要不紧急', color: '#64748B' },
]

//自定义彩色标签实体类型
export interface PlanTag {
  id: string
  label: string
  color: string // 标准 #RRGGBB 十六进制颜色
}

//自定义标签输入类型
export interface PlanTagInput {
  id?: string
  label: string
  color: string
}
//允许省略 id，由仓储或工具层自动补齐

//计划图片附件实体类型
export interface PlanImage {
  id: string
  src: string // 压缩后的 data:image/... 或 http(s):// 图片地址
  name: string
}

//计划图片附件输入类型
export interface PlanImageInput {
  id?: string
  src: string
  name: string
}
//允许省略 id，由仓储或工具层自动补齐

//个人计划组实体类型（仅存自建计划组；虚拟项目计划组不落库）
export interface PlanGroup {
  id: string
  name: string
  order: number
  createdAt: number
  updatedAt: number
}

//个人计划组新建与重命名入参
export interface PlanGroupInput {
  name: string
  order?: number
}

//计划任务实体类型
export interface PlanTask {
  id: string
  title: string
  status: PlanTaskStatus
  order: number
  dueAt: number | null
  assigneeEmail?: string | null
}

//计划任务输入类型（允许省略 id 与 order，由仓储或工具层补齐）
export interface PlanTaskInput {
  id?: string
  title: string
  status: PlanTaskStatus
  order?: number
  dueAt?: number | null
  assigneeEmail?: string | null
}

//个人计划完整实体类型
export interface PersonalPlan {
  id: string
  title: string
  note: string
  startAt: number // epoch 毫秒
  endAt: number // epoch 毫秒
  status: PlanStatus
  tags: PlanTag[]
  images: PlanImage[]
  source: 'personal'
  groupId?: string | null
  progress?: number // 0-100 整数
  progressManualOverride?: boolean
  tasks?: PlanTask[]
  createdAt: number
  updatedAt: number
}
//时间戳统一用毫秒数，便于持久化存储与区间比对

//分配给当前用户的项目计划视图模型（二期由后端项目模块聚合注入，个人视角不落库）
export interface AssignedProjectPlan {
  id: string
  title: string
  note: string
  startAt: number
  endAt: number
  status: PlanStatus
  tags: PlanTag[]
  images: PlanImage[]
  source: 'project'
  projectId: string
  projectName: string
  subProjectId: string
  subProjectName: string
  projectArchived?: boolean
  issueId?: string | null
  issueTitle?: string | null
  assigneeEmail?: string | null
  assigneeName?: string | null
  progress?: number
  progressManualOverride?: boolean
  tasks?: PlanTask[]
  createdAt: number
  updatedAt: number
}

//个人工作区统一展示的计划联合类型（个人自建 + 项目分配）
export type PersonalWorkspacePlan = PersonalPlan | AssignedProjectPlan

//计划与任务负责人选择项
export interface PlanMemberOption {
  email: string
  displayName?: string
}

//个人计划新建与更新入参类型
export interface PersonalPlanInput {
  title: string
  note: string
  startAt: number
  endAt: number
  status: PlanStatus
  tags?: PlanTagInput[]
  images?: PlanImageInput[]
  groupId?: string | null
  progress?: number
  progressManualOverride?: boolean
  tasks?: PlanTaskInput[]
}
//可选字段兼容局部状态切换、旧调用与增量更新
