//个人计划统计与时间分布单元测试
//二期扩展项目统计时同步补充用例。

import { describe, expect, it } from 'vitest'

import type { PersonalPlan, PlanStatus } from '@/types/TodoConstant'
import {
  getPendingPlans,
  getPlanInsights,
  getPlanStatusInsights,
  getPlanSummary,
  getPlanTimeInsights,
  getTimelinePlans,
  isPlanOverdue,
} from '../plan-insights'

//构造本地时区时间戳
function localTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime()
}

//构造测试用个人计划实体
function makePlan(
  overrides: Partial<PersonalPlan> & { id: string; status: PlanStatus },
): PersonalPlan {
  const defaultStart = localTime(2026, 6, 15, 10, 0)
  const defaultEnd = localTime(2026, 6, 15, 11, 0)
  return {
    title: `计划 ${overrides.id}`,
    note: '',
    startAt: defaultStart,
    endAt: defaultEnd,
    tags: [],
    images: [],
    source: 'personal',
    createdAt: defaultStart - 60_000,
    updatedAt: defaultStart - 60_000,
    ...overrides,
  }
}

//验证汇总统计、延期判定与时间轴
describe('plan-insights', () => {
  const now = localTime(2026, 6, 15, 14, 0)

  it('returns zeroed snapshot for empty list', () => {
    const snapshot = getPlanInsights([], now)

    expect(snapshot.summary).toEqual({
      totalCount: 0,
      pendingCount: 0,
      completedCount: 0,
      cancelledCount: 0,
      completionRate: 0,
    })
    expect(snapshot.time).toEqual({
      overdueCount: 0,
      todayCount: 0,
      nextSevenDaysCount: 0,
      scheduledHours: 0,
    })
    expect(snapshot.statuses).toEqual([
      { status: 'not_started', label: '未开始', count: 0, percentage: 0 },
      { status: 'in_progress', label: '进行中', count: 0, percentage: 0 },
      { status: 'completed', label: '已完成', count: 0, percentage: 0 },
      { status: 'cancelled', label: '已取消', count: 0, percentage: 0 },
    ])
    expect(snapshot.pendingPlans).toEqual([])
    expect(snapshot.timelinePlans).toEqual([])
  })

  it('computes summary counts, completion rate and four-status distribution accurately', () => {
    const plans: PersonalPlan[] = [
      makePlan({ id: 'p1', status: 'not_started' }),
      makePlan({ id: 'p2', status: 'in_progress' }),
      makePlan({ id: 'p3', status: 'completed' }),
      makePlan({ id: 'p4', status: 'completed' }),
      makePlan({ id: 'p5', status: 'cancelled' }),
    ]

    expect(getPlanSummary(plans)).toEqual({
      totalCount: 5,
      pendingCount: 2,
      completedCount: 2,
      cancelledCount: 1,
      completionRate: 40,
    })

    expect(getPlanStatusInsights(plans)).toEqual([
      { status: 'not_started', label: '未开始', count: 1, percentage: 20 },
      { status: 'in_progress', label: '进行中', count: 1, percentage: 20 },
      { status: 'completed', label: '已完成', count: 2, percentage: 40 },
      { status: 'cancelled', label: '已取消', count: 1, percentage: 20 },
    ])
  })

  it('marks only pending plans with endAt < now as overdue and excludes completed/cancelled', () => {
    const overdueNotStarted = makePlan({
      id: 'overdue-ns',
      status: 'not_started',
      startAt: localTime(2026, 6, 15, 9, 0),
      endAt: localTime(2026, 6, 15, 13, 55),
    })
    const overdueInProgress = makePlan({
      id: 'overdue-ip',
      status: 'in_progress',
      startAt: localTime(2026, 6, 14, 10, 0),
      endAt: localTime(2026, 6, 14, 12, 0),
    })
    const exactNow = makePlan({
      id: 'exact-now',
      status: 'in_progress',
      startAt: localTime(2026, 6, 15, 12, 0),
      endAt: now,
    })
    const completedPast = makePlan({
      id: 'done-past',
      status: 'completed',
      startAt: localTime(2026, 6, 14, 9, 0),
      endAt: localTime(2026, 6, 14, 11, 0),
    })
    const cancelledPast = makePlan({
      id: 'cancel-past',
      status: 'cancelled',
      startAt: localTime(2026, 6, 14, 9, 0),
      endAt: localTime(2026, 6, 14, 11, 0),
    })

    expect(isPlanOverdue(overdueNotStarted, now)).toBe(true)
    expect(isPlanOverdue(overdueInProgress, now)).toBe(true)
    expect(isPlanOverdue(exactNow, now)).toBe(false)
    expect(isPlanOverdue(completedPast, now)).toBe(false)
    expect(isPlanOverdue(cancelledPast, now)).toBe(false)

    const time = getPlanTimeInsights(
      [overdueNotStarted, overdueInProgress, exactNow, completedPast, cancelledPast],
      now,
    )
    expect(time.overdueCount).toBe(2)
  })

  it('counts today and next-7-days overlaps across midnight and calculates scheduled hours excluding cancelled', () => {
    const plans: PersonalPlan[] = [
      // 昨天 22:00 - 今天 00:00（刚好结束在今天起点，不与今天重叠；非取消：2h）
      makePlan({
        id: 'ended-at-midnight',
        status: 'completed',
        startAt: localTime(2026, 6, 14, 22, 0),
        endAt: localTime(2026, 6, 15, 0, 0),
      }),
      // 昨天 23:00 - 今天 01:30（跨天重叠今天与未来 7 天；非取消：2.5h；已完成不延期）
      makePlan({
        id: 'cross-from-yesterday',
        status: 'completed',
        startAt: localTime(2026, 6, 14, 23, 0),
        endAt: localTime(2026, 6, 15, 1, 30),
      }),
      // 今天 23:00 - 明天 01:00（跨天重叠今天与未来 7 天；非取消：2h）
      makePlan({
        id: 'cross-to-tomorrow',
        status: 'not_started',
        startAt: localTime(2026, 6, 15, 23, 0),
        endAt: localTime(2026, 6, 16, 1, 0),
      }),
      // 第 7 天（6 月 21 日，含今天为第 7 天）23:00 - 第 8 天 00:15（重叠未来 7 天；非取消：1.25h）
      makePlan({
        id: 'day-6-overlap',
        status: 'in_progress',
        startAt: localTime(2026, 6, 21, 23, 0),
        endAt: localTime(2026, 6, 22, 0, 15),
      }),
      // 第 8 天 00:00 - 02:00（不在未来 7 天窗口内；非取消：2h）
      makePlan({
        id: 'day-7-outside',
        status: 'not_started',
        startAt: localTime(2026, 6, 22, 0, 0),
        endAt: localTime(2026, 6, 22, 2, 0),
      }),
      // 今天已取消的计划（计入今日与未来 7 天重叠，但不计入累计排期时长）
      makePlan({
        id: 'cancelled-today',
        status: 'cancelled',
        startAt: localTime(2026, 6, 15, 15, 0),
        endAt: localTime(2026, 6, 15, 18, 0),
      }),
    ]

    const time = getPlanTimeInsights(plans, now)
    // 今日重叠：cross-from-yesterday, cross-to-tomorrow, cancelled-today -> 3
    expect(time.todayCount).toBe(3)
    // 未来 7 天重叠（6/15 00:00 ~ 6/22 00:00）：再加 day-6-overlap -> 4
    expect(time.nextSevenDaysCount).toBe(4)
    // 非已取消时长：2 + 2.5 + 2 + 1.25 + 2 = 9.75 -> 保留 1 位小数 9.8
    expect(time.scheduledHours).toBe(9.8)
  })

  it('sorts pending plans chronologically with overdue flags and limits timeline cleanly', () => {
    const plans: PersonalPlan[] = [
      makePlan({
        id: 'later',
        status: 'not_started',
        startAt: localTime(2026, 6, 16, 9, 0),
        endAt: localTime(2026, 6, 16, 10, 0),
      }),
      makePlan({
        id: 'overdue-first',
        status: 'in_progress',
        startAt: localTime(2026, 6, 15, 8, 0),
        endAt: localTime(2026, 6, 15, 9, 0),
      }),
      makePlan({
        id: 'done-mid',
        status: 'completed',
        startAt: localTime(2026, 6, 15, 10, 0),
        endAt: localTime(2026, 6, 15, 11, 0),
      }),
      makePlan({
        id: 'cancelled-skip',
        status: 'cancelled',
        startAt: localTime(2026, 6, 15, 11, 0),
        endAt: localTime(2026, 6, 15, 12, 0),
      }),
    ]

    const pending = getPendingPlans(plans, now)
    expect(pending.map((item) => [item.plan.id, item.overdue])).toEqual([
      ['overdue-first', true],
      ['later', false],
    ])

    const timeline = getTimelinePlans(plans, now, 2)
    expect(timeline.map((item) => item.plan.id)).toEqual(['overdue-first', 'done-mid'])

    //昨天刚好在今天 00:00 结束的已完成计划不应挤占“今日及未来”优先名额
    const midnightBoundaryPlans: PersonalPlan[] = [
      makePlan({
        id: 'ended-exactly-midnight',
        status: 'completed',
        startAt: localTime(2026, 6, 14, 22, 0),
        endAt: localTime(2026, 6, 15, 0, 0),
      }),
      makePlan({
        id: 'today-active',
        status: 'not_started',
        startAt: localTime(2026, 6, 15, 9, 0),
        endAt: localTime(2026, 6, 15, 10, 0),
      }),
      makePlan({
        id: 'tomorrow-active',
        status: 'not_started',
        startAt: localTime(2026, 6, 16, 9, 0),
        endAt: localTime(2026, 6, 16, 10, 0),
      }),
    ]
    expect(getTimelinePlans(midnightBoundaryPlans, now, 2).map((item) => item.plan.id)).toEqual([
      'today-active',
      'tomorrow-active',
    ])
  })
})
