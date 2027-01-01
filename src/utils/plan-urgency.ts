//个人计划逾期与临近截止紧急度判定工具
//二期接入服务端提醒阈值时，可改为可配置窗口。

import type { UiCardVariant } from 'photstatt-ui'

import type { PersonalPlan, PlanSource } from '@/types/TodoConstant'
import { isPendingPlan } from './plan'
import { isVisibleWorkspacePlan } from './plan-filter'
import { isPlanOverdue } from './plan-insights'

type PlanUrgencyInput = Pick<PersonalPlan, 'endAt' | 'status'> & {
  source?: PlanSource
  projectArchived?: boolean
}

//定义临近截止预警时间窗口（24 小时）
export const DEADLINE_SOON_WINDOW_MS = 24 * 60 * 60_000

//定义计划三级紧急度语义类型
export type PlanUrgency = 'overdue' | 'deadline_soon' | 'normal'

//定义列表级紧急计划计数结构
export interface PlanUrgencyCounts {
  overdueCount: number
  deadlineSoonCount: number
}

//计算单条计划在指定时刻的紧急度（已归档项目计划不计入预警）
export function getPlanUrgency(
  plan: PlanUrgencyInput,
  now: number = Date.now(),
): PlanUrgency {
  if (!isVisibleWorkspacePlan(plan) || !isPendingPlan(plan)) return 'normal'
  if (isPlanOverdue(plan, now)) return 'overdue'
  if (plan.endAt - now <= DEADLINE_SOON_WINDOW_MS) return 'deadline_soon'
  return 'normal'
}
//已完成、已取消或已归档项目计划始终返回 normal，不再触发橙红视觉催促

//聚合一组计划中的最高紧急度
export function getHighestPlanUrgency(
  plans: readonly PlanUrgencyInput[],
  now: number = Date.now(),
): PlanUrgency {
  let hasDeadlineSoon = false
  for (const plan of plans) {
    const level = getPlanUrgency(plan, now)
    if (level === 'overdue') return 'overdue'
    if (level === 'deadline_soon') hasDeadlineSoon = true
  }
  return hasDeadlineSoon ? 'deadline_soon' : 'normal'
}
//一旦命中 overdue 立即短路返回，确保红色逾期优先级高于橙色临近截止

//统计逾期与临近截止计划数
export function countUrgentPlans(
  plans: readonly PlanUrgencyInput[],
  now: number = Date.now(),
): PlanUrgencyCounts {
  let overdueCount = 0
  let deadlineSoonCount = 0

  for (const plan of plans) {
    const level = getPlanUrgency(plan, now)
    if (level === 'overdue') overdueCount += 1
    else if (level === 'deadline_soon') deadlineSoonCount += 1
  }

  return { overdueCount, deadlineSoonCount }
}

//将紧急度映射为 UiCard 原生 variant
export function resolveUrgencyCardVariant(urgency: PlanUrgency): UiCardVariant {
  if (urgency === 'overdue') return 'overdue'
  if (urgency === 'deadline_soon') return 'deadline'
  return 'default'
}
//常规态返回 default，沿用组件库默认压扁降噪的理性蓝斜纹
