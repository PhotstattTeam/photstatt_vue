//个人 Todo 状态、标签与图片类型定义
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

//标签与图片的数量、长度及默认色常量
export const MAX_PLAN_TAG_COUNT = 8
export const MAX_PLAN_TAG_LABEL_LENGTH = 20
export const MAX_PLAN_IMAGE_COUNT = 4
export const MAX_PLAN_IMAGE_NAME_LENGTH = 120
export const DEFAULT_PLAN_TAG_COLOR = '#2C64B8'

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
  createdAt: number
  updatedAt: number
}
//时间戳统一用毫秒数，便于持久化存储与区间比对

//个人计划新建与更新入参类型
export interface PersonalPlanInput {
  title: string
  note: string
  startAt: number
  endAt: number
  status: PlanStatus
  tags?: PlanTagInput[]
  images?: PlanImageInput[]
}
//tags 与 images 设为可选，兼容局部状态切换等调用
