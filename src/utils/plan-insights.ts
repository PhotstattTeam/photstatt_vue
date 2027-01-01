//个人计划统计与时间分布纯函数
//二期可按需扩展计划组与团队维度统计。

import {
  PLAN_SOURCE_LABELS,
  PLAN_SOURCES,
  PLAN_STATUS_LABELS,
  PLAN_STATUSES,
  type PersonalWorkspacePlan,
  type PlanGroup,
  type PlanSource,
  type PlanStatus,
} from '@/types/TodoConstant'
import { clampPlanProgress, countCompletedTasks, isPendingPlan, resolvePlanProgress, sortPlansByStartAt } from './plan'
import {
  buildWorkspaceGroupBuckets,
  filterVisibleWorkspacePlans,
  type WorkspaceGroupKind,
} from './plan-filter'
import { addLocalDays, getLocalDayStart, ONE_HOUR_MS, overlapsTimeRange } from './time'

//定义时间轴默认展示条数常量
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

export interface PlanInsightItem<T extends PersonalWorkspacePlan = PersonalWorkspacePlan> {
  plan: T
  overdue: boolean
}

export interface PlanTaskInsights {
  plansWithTasksCount: number
  totalTasks: number
  todoTasks: number
  inProgressTasks: number
  completedTasks: number
  taskCompletionRate: number
  averagePlanProgress: number
  manualOverrideCount: number
}

export interface PlanGroupInsight {
  id: string
  kind: WorkspaceGroupKind
  label: string
  totalCount: number
  completedCount: number
  pendingCount: number
  overdueCount: number
  completionRate: number
  sharePercentage: number
}

export interface PlanSourceInsight {
  source: PlanSource
  label: string
  count: number
  completedCount: number
  pendingCount: number
  percentage: number
  completionRate: number
}

export interface PlanInsightsSnapshot {
  summary: PlanSummary
  time: PlanTimeInsights
  statuses: PlanStatusInsight[]
  pendingPlans: PlanInsightItem[]
  timelinePlans: PlanInsightItem[]
}

//判断计划是否已延期
export function isPlanOverdue(
  plan: Pick<PersonalWorkspacePlan, 'endAt' | 'status'>,
  now: number = Date.now(),
): boolean {
  return isPendingPlan(plan) && plan.endAt < now
}
//派生状态不写回存储，已完成与已取消计划不计为延期

//判断计划时间段是否与区间重叠
function overlapsRange(
  plan: Pick<PersonalWorkspacePlan, 'startAt' | 'endAt'>,
  windowStart: number,
  windowEnd: number,
): boolean {
  return overlapsTimeRange(plan.startAt, plan.endAt, windowStart, windowEnd)
}
//采用半开区间 [windowStart, windowEnd) 判定，刚好落在零点边界不误算重叠

//计算核心汇总计数与完成率（自动排除已归档项目计划）
export function getPlanSummary(
  plans: readonly { status: PlanStatus; source?: PlanSource; projectArchived?: boolean }[],
): PlanSummary {
  const visiblePlans = plans.filter(
    (plan) => !(plan.source === 'project' && plan.projectArchived === true),
  )
  const totalCount = visiblePlans.length
  let pendingCount = 0
  let completedCount = 0
  let cancelledCount = 0

  for (const plan of visiblePlans) {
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
  plans: readonly PersonalWorkspacePlan[],
  now: number = Date.now(),
): PlanTimeInsights {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const todayStart = getLocalDayStart(now)
  const tomorrowStart = addLocalDays(todayStart, 1)
  const nextSevenDaysEnd = addLocalDays(todayStart, 7)

  let overdueCount = 0
  let todayCount = 0
  let nextSevenDaysCount = 0
  let totalScheduledMs = 0

  for (const plan of visiblePlans) {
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
export function getPlanStatusInsights(
  plans: readonly PersonalWorkspacePlan[],
): PlanStatusInsight[] {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const total = visiblePlans.length
  const counts: Record<PlanStatus, number> = {
    not_started: 0,
    in_progress: 0,
    completed: 0,
    cancelled: 0,
  }

  for (const plan of visiblePlans) {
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

//汇总子任务完成情况与计划整体进度指标
export function getPlanTaskInsights(plans: readonly PersonalWorkspacePlan[]): PlanTaskInsights {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  let plansWithTasksCount = 0
  let totalTasks = 0
  let todoTasks = 0
  let inProgressTasks = 0
  let completedTasks = 0
  let progressSum = 0
  let manualOverrideCount = 0

  for (const plan of visiblePlans) {
    const tasks = Array.isArray(plan.tasks) ? plan.tasks : []
    if (tasks.length > 0) {
      plansWithTasksCount += 1
      totalTasks += tasks.length
      for (const task of tasks) {
        if (task.status === 'completed') {
          completedTasks += 1
        } else if (task.status === 'in_progress') {
          inProgressTasks += 1
        } else {
          todoTasks += 1
        }
      }
    }

    if (plan.progressManualOverride === true) {
      manualOverrideCount += 1
    }

    progressSum += clampPlanProgress(
      resolvePlanProgress(tasks, plan.progress, plan.progressManualOverride),
      0,
    )
  }

  const taskCompletionRate =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100)
  const averagePlanProgress =
    visiblePlans.length === 0 ? 0 : Math.round(progressSum / visiblePlans.length)

  return {
    plansWithTasksCount,
    totalTasks,
    todoTasks,
    inProgressTasks,
    completedTasks,
    taskCompletionRate,
    averagePlanProgress,
    manualOverrideCount,
  }
}

//按自建计划组、未分组与虚拟项目计划组统计数量、完成率与逾期数
export function getPlanGroupInsights(
  plans: readonly PersonalWorkspacePlan[],
  groups: readonly PlanGroup[],
  now: number = Date.now(),
): PlanGroupInsight[] {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const totalPlans = visiblePlans.length
  const buckets = buildWorkspaceGroupBuckets(visiblePlans, groups, {
    includeEmptyPersonalGroups: true,
  })

  return buckets.map((bucket) => {
    const totalCount = bucket.plans.length
    let completedCount = 0
    let pendingCount = 0
    let overdueCount = 0

    for (const plan of bucket.plans) {
      if (plan.status === 'completed') {
        completedCount += 1
      } else if (isPendingPlan(plan)) {
        pendingCount += 1
        if (isPlanOverdue(plan, now)) {
          overdueCount += 1
        }
      }
    }

    return {
      id: bucket.id,
      kind: bucket.kind,
      label: bucket.label,
      totalCount,
      completedCount,
      pendingCount,
      overdueCount,
      completionRate: totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100),
      sharePercentage: totalPlans === 0 ? 0 : Math.round((totalCount / totalPlans) * 100),
    }
  })
}

//按来源（个人自建 / 项目分配）统计数量、占比与完成率
export function getPlanSourceInsights(
  plans: readonly PersonalWorkspacePlan[],
): PlanSourceInsight[] {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const total = visiblePlans.length
  const bucketMap: Record<PlanSource, { count: number; completedCount: number; pendingCount: number }> = {
    personal: { count: 0, completedCount: 0, pendingCount: 0 },
    project: { count: 0, completedCount: 0, pendingCount: 0 },
  }

  for (const plan of visiblePlans) {
    const target = bucketMap[plan.source]
    target.count += 1
    if (plan.status === 'completed') {
      target.completedCount += 1
    } else if (isPendingPlan(plan)) {
      target.pendingCount += 1
    }
  }

  return PLAN_SOURCES.map((source) => {
    const stat = bucketMap[source]
    return {
      source,
      label: PLAN_SOURCE_LABELS[source],
      count: stat.count,
      completedCount: stat.completedCount,
      pendingCount: stat.pendingCount,
      percentage: total === 0 ? 0 : Math.round((stat.count / total) * 100),
      completionRate: stat.count === 0 ? 0 : Math.round((stat.completedCount / stat.count) * 100),
    }
  })
}

function buildPendingPlansFromSorted(
  sorted: readonly PersonalWorkspacePlan[],
  now: number,
): PlanInsightItem[] {
  const items: PlanInsightItem[] = []
  for (const plan of sorted) {
    if (!isPendingPlan(plan)) continue
    items.push({
      plan,
      overdue: isPlanOverdue(plan, now),
    })
  }
  return items
}

function buildTimelinePlansFromSorted(
  sorted: readonly PersonalWorkspacePlan[],
  now: number,
  limit: number,
): PlanInsightItem[] {
  if (sorted.length === 0 || !Number.isFinite(limit) || limit <= 0) return []
  const safeLimit = Math.floor(limit)
  if (safeLimit <= 0) return []

  if (sorted.length <= safeLimit) {
    return sorted.map((plan) => ({
      plan,
      overdue: isPlanOverdue(plan, now),
    }))
  }

  const todayStart = getLocalDayStart(now)
  const overduePlans = sorted.filter((plan) => isPlanOverdue(plan, now))
  const upcomingPlans = sorted.filter((plan) => !isPlanOverdue(plan, now) && plan.endAt > todayStart)

  let selected: PersonalWorkspacePlan[]
  if (overduePlans.length + upcomingPlans.length >= safeLimit) {
    if (overduePlans.length === 0) {
      selected = upcomingPlans.slice(0, safeLimit)
    } else if (upcomingPlans.length === 0) {
      selected = overduePlans.slice(-safeLimit)
    } else {
      //逾期与今日/未来计划同时存在时各保留名额，避免大量历史逾期挤掉今日正在进行的计划
      const reservedUpcoming = Math.min(upcomingPlans.length, Math.max(1, Math.ceil(safeLimit / 2)))
      const overdueQuota = Math.min(overduePlans.length, safeLimit - reservedUpcoming)
      const finalUpcomingQuota = Math.min(upcomingPlans.length, safeLimit - overdueQuota)
      const pickedOverdue = overdueQuota > 0 ? overduePlans.slice(-overdueQuota) : []
      const pickedUpcoming = finalUpcomingQuota > 0 ? upcomingPlans.slice(0, finalUpcomingQuota) : []
      selected = sortPlansByStartAt([...pickedOverdue, ...pickedUpcoming])
    }
  } else {
    const prioritized = [...overduePlans, ...upcomingPlans]
    const prioritizedIds = new Set(prioritized.map((plan) => plan.id))
    const remaining = sorted.filter((plan) => !prioritizedIds.has(plan.id))
    const needed = safeLimit - prioritized.length
    const pickedRemaining = needed > 0 ? remaining.slice(-needed) : []
    selected = sortPlansByStartAt([...pickedRemaining, ...prioritized])
  }

  return selected.map((plan) => ({
    plan,
    overdue: isPlanOverdue(plan, now),
  }))
}

//提取并标注待推进计划列表（先过滤待推进再排序）
export function getPendingPlans(
  plans: readonly PersonalWorkspacePlan[],
  now: number = Date.now(),
): PlanInsightItem[] {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const pending = visiblePlans.filter((plan) => isPendingPlan(plan))
  return sortPlansByStartAt(pending).map((plan) => ({
    plan,
    overdue: isPlanOverdue(plan, now),
  }))
}

//提取近期日程时间轴列表
export function getTimelinePlans(
  plans: readonly PersonalWorkspacePlan[],
  now: number = Date.now(),
  limit: number = DEFAULT_TIMELINE_LIMIT,
): PlanInsightItem[] {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  if (visiblePlans.length === 0 || !Number.isFinite(limit) || Math.floor(limit) <= 0) return []
  return buildTimelinePlansFromSorted(sortPlansByStartAt(visiblePlans), now, limit)
}
//优先保留已延期与今日（严格晚于当日零点）及之后计划，数量不足时从最近历史记录中回补

//组装数据统计页完整快照（单次排序复用）
export function getPlanInsights(
  plans: readonly PersonalWorkspacePlan[],
  now: number = Date.now(),
): PlanInsightsSnapshot {
  const visiblePlans = filterVisibleWorkspacePlans(plans)
  const sorted = sortPlansByStartAt(visiblePlans)
  return {
    summary: getPlanSummary(sorted),
    time: getPlanTimeInsights(sorted, now),
    statuses: getPlanStatusInsights(sorted),
    pendingPlans: buildPendingPlansFromSorted(sorted, now),
    timelinePlans: buildTimelinePlansFromSorted(sorted, now, DEFAULT_TIMELINE_LIMIT),
  }
}

//辅助导出：读取单条计划任务进度摘要供列表与统计页共用
export function formatPlanProgressSummary(plan: PersonalWorkspacePlan): string | null {
  const taskStats = countCompletedTasks(plan.tasks)
  const progress = clampPlanProgress(
    resolvePlanProgress(plan.tasks, plan.progress, plan.progressManualOverride),
    0,
  )
  if (progress <= 0 && taskStats.total === 0) {
    return null
  }
  const parts = [`进度 ${progress}%`]
  if (taskStats.total > 0) {
    parts.push(`任务 ${taskStats.completed}/${taskStats.total}`)
  }
  if (plan.progressManualOverride === true) {
    parts.push('手动')
  }
  return parts.join(' · ')
}
