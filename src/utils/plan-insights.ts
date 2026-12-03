//个人计划统计与时间分布纯函数
//二期可按需扩展计划组与团队维度统计。

import {
  PLAN_STATUS_LABELS,
  PLAN_STATUSES,
  type PersonalPlan,
  type PlanStatus,
} from '@/types/TodoConstant'

//定义排期时长与时间轴默认常量
const ONE_HOUR_MS = 60 * 60_000
const DEFAULT_TIMELINE_LIMIT = 8

//定义统计快照与明细数据结构
export interface PlanSummary {
  totalCount: number
  pendingCount: number
  completedCount: number
  cancelledCount: number
  completionRate: number
}

export interface PlanTimeInsights {
  overdueCount: number
  todayCount: number
  nextSevenDaysCount: number
  scheduledHours: number
}

export interface PlanStatusInsight {
  status: PlanStatus
  label: string
  count: number
  percentage: number
}

export interface PlanInsightItem {
  plan: PersonalPlan
  overdue: boolean
}

export interface PlanInsightsSnapshot {
  summary: PlanSummary
  time: PlanTimeInsights
  statuses: PlanStatusInsight[]
  pendingPlans: PlanInsightItem[]
  timelinePlans: PlanInsightItem[]
}

//按开始与创建时间升序排列计划
function sortPlansChronologically(plans: readonly PersonalPlan[]): PersonalPlan[] {
  return [...plans].sort((a, b) => a.startAt - b.startAt || a.createdAt - b.createdAt)
}
//先浅拷贝再排序，避免改动外部传入数组引发响应式副作用

//计算本地时区当日零点时间戳
function getLocalDayStart(timestamp: number): number {
  const date = new Date(timestamp)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

//按本地日历天数偏移零点边界
function addLocalDays(dayStart: number, days: number): number {
  const date = new Date(dayStart)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime()
}
//用 Date 日历加减替代固定加 24 小时，避免夏令时切换日出现 23/25 小时偏差

//判断计划是否处于待处理状态
export function isPendingPlan(plan: Pick<PersonalPlan, 'status'>): boolean {
  return plan.status === 'not_started' || plan.status === 'in_progress'
}

//判断计划是否已延期
export function isPlanOverdue(
  plan: Pick<PersonalPlan, 'endAt' | 'status'>,
  now: number = Date.now(),
): boolean {
  return isPendingPlan(plan) && plan.endAt < now
}
//派生状态不写回存储，已完成与已取消计划不计为延期

//判断计划时间段是否与区间重叠
function overlapsRange(
  plan: Pick<PersonalPlan, 'startAt' | 'endAt'>,
  windowStart: number,
  windowEnd: number,
): boolean {
  return plan.endAt > windowStart && plan.startAt < windowEnd
}
//采用半开区间 [windowStart, windowEnd) 判定，刚好落在零点边界不误算重叠

//计算核心汇总计数与完成率
export function getPlanSummary(plans: readonly PersonalPlan[]): PlanSummary {
  const totalCount = plans.length
  let pendingCount = 0
  let completedCount = 0
  let cancelledCount = 0

  for (const plan of plans) {
    if (plan.status === 'completed') {
      completedCount += 1
    } else if (plan.status === 'cancelled') {
      cancelledCount += 1
    } else {
      pendingCount += 1
    }
  }

  const completionRate = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100)

  return {
    totalCount,
    pendingCount,
    completedCount,
    cancelledCount,
    completionRate,
  }
}
//空列表完成率固定返回 0，避免分母为零导致 NaN

//计算时间分布与累计排期时长
export function getPlanTimeInsights(
  plans: readonly PersonalPlan[],
  now: number = Date.now(),
): PlanTimeInsights {
  const todayStart = getLocalDayStart(now)
  const tomorrowStart = addLocalDays(todayStart, 1)
  const nextSevenDaysEnd = addLocalDays(todayStart, 7)

  let overdueCount = 0
  let todayCount = 0
  let nextSevenDaysCount = 0
  let totalScheduledMs = 0

  for (const plan of plans) {
    if (isPlanOverdue(plan, now)) {
      overdueCount += 1
    }
    if (overlapsRange(plan, todayStart, tomorrowStart)) {
      todayCount += 1
    }
    if (overlapsRange(plan, todayStart, nextSevenDaysEnd)) {
      nextSevenDaysCount += 1
    }
    if (plan.status !== 'cancelled' && plan.endAt > plan.startAt) {
      totalScheduledMs += plan.endAt - plan.startAt
    }
  }

  const scheduledHours = Math.round((totalScheduledMs / ONE_HOUR_MS) * 10) / 10

  return {
    overdueCount,
    todayCount,
    nextSevenDaysCount,
    scheduledHours,
  }
}
//累计排期排除已取消计划，先乘 10 取整再除 10 保留一位小数

//按四态统计数量与占比
export function getPlanStatusInsights(plans: readonly PersonalPlan[]): PlanStatusInsight[] {
  const total = plans.length
  const counts: Record<PlanStatus, number> = {
    not_started: 0,
    in_progress: 0,
    completed: 0,
    cancelled: 0,
  }

  for (const plan of plans) {
    counts[plan.status] += 1
  }

  return PLAN_STATUSES.map((status) => {
    const count = counts[status]
    return {
      status,
      label: PLAN_STATUS_LABELS[status],
      count,
      percentage: total === 0 ? 0 : Math.round((count / total) * 100),
    }
  })
}

//提取并标注待推进计划列表
export function getPendingPlans(
  plans: readonly PersonalPlan[],
  now: number = Date.now(),
): PlanInsightItem[] {
  return sortPlansChronologically(plans)
    .filter((plan) => isPendingPlan(plan))
    .map((plan) => ({
      plan,
      overdue: isPlanOverdue(plan, now),
    }))
}

//提取近期日程时间轴列表
export function getTimelinePlans(
  plans: readonly PersonalPlan[],
  now: number = Date.now(),
  limit: number = DEFAULT_TIMELINE_LIMIT,
): PlanInsightItem[] {
  if (plans.length === 0 || limit <= 0) return []

  const sorted = sortPlansChronologically(plans)
  if (sorted.length <= limit) {
    return sorted.map((plan) => ({
      plan,
      overdue: isPlanOverdue(plan, now),
    }))
  }

  const todayStart = getLocalDayStart(now)
  const prioritized = sorted.filter((plan) => isPlanOverdue(plan, now) || plan.endAt >= todayStart)

  let selected: PersonalPlan[]
  if (prioritized.length >= limit) {
    selected = prioritized.slice(0, limit)
  } else {
    const prioritizedIds = new Set(prioritized.map((plan) => plan.id))
    const remaining = sorted.filter((plan) => !prioritizedIds.has(plan.id))
    const needed = limit - prioritized.length
    selected = sortPlansChronologically([...remaining.slice(-needed), ...prioritized])
  }

  return selected.map((plan) => ({
    plan,
    overdue: isPlanOverdue(plan, now),
  }))
}
//优先保留已延期与今日及之后计划，数量不足时从最近历史记录中回补

//组装数据统计页完整快照
export function getPlanInsights(
  plans: readonly PersonalPlan[],
  now: number = Date.now(),
): PlanInsightsSnapshot {
  return {
    summary: getPlanSummary(plans),
    time: getPlanTimeInsights(plans, now),
    statuses: getPlanStatusInsights(plans),
    pendingPlans: getPendingPlans(plans, now),
    timelinePlans: getTimelinePlans(plans, now),
  }
}
