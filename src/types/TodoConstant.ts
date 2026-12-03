//组件总作用：项目组件todo的类型，状态的常量类型

//个人todo的四个状态规定，类型为常量
export const PLAN_STATUSES = [
  'not_started',
  'in_progress',
  'completed',
  'cancelled',
] as const

//将值转化为常数
export type PlanStatus = (typeof PLAN_STATUSES)[number]//number是数字下标,即前面四个状态的index

//给状态名以中文标签，便于日后更改
export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  not_started: '未开始',
  in_progress: '进行中',
  completed: '已完成',
  cancelled: '已取消',
}

//规定todo组件的合法数据类型（system）
export interface PersonalPlan {
  id: string
  title: string
  note: string
  startAt: number   // epoch 毫秒
  endAt: number     // epoch 毫秒
  status: PlanStatus
  source: 'personal'
  createdAt: number
  updatedAt: number
}
//解释：之所以使用毫秒，是因为方便储存数据，可以成为一个纯数字串，而且方便两个值相互对比

//规定todo组件用户输入的合法数据类型（user）
export interface PersonalPlanInput {
  title: string
  note: string
  startAt: number
  endAt: number
  status: PlanStatus
}