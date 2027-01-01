//个人计划统计与时间分布单元测试
//二期扩展项目统计时同步补充用例。

import { describe, expect, it } from 'vitest'

import type {
  AssignedProjectPlan,
  PersonalPlan,
  PlanGroup,
  PlanStatus,
} from '@/types/TodoConstant'
import {
  formatPlanProgressSummary,
  getPendingPlans,
  getPlanGroupInsights,
  getPlanInsights,
  getPlanSourceInsights,
  getPlanStatusInsights,
  getPlanSummary,
  getPlanTaskInsights,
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

    //超过 8 条逾期计划时仍保留今日进行中计划在近期日程时间轴内
    const manyOverdueAndToday: PersonalPlan[] = [
      ...Array.from({ length: 9 }, (_, i) =>
        makePlan({
          id: `ov-${i + 1}`,
          status: 'not_started',
          startAt: localTime(2026, 6, i + 1, 9, 0),
          endAt: localTime(2026, 6, i + 1, 10, 0),
        }),
      ),
      makePlan({
        id: 'today-running',
        status: 'in_progress',
        startAt: localTime(2026, 6, 15, 14, 0),
        endAt: localTime(2026, 6, 15, 15, 0),
      }),
    ]
    const timelineIds = getTimelinePlans(manyOverdueAndToday, now, 8).map((item) => item.plan.id)
    expect(timelineIds).toHaveLength(8)
    expect(timelineIds).toContain('today-running')
  })

  it('computes task, group, and source insights while excluding archived project plans', () => {
    const groups: PlanGroup[] = [
      { id: 'g-work', name: '工作日常', order: 0, createdAt: 1, updatedAt: 1 },
      { id: 'g-empty', name: '预留分组', order: 1, createdAt: 2, updatedAt: 2 },
    ]
    const pWork = makePlan({
      id: 'p-work',
      status: 'in_progress',
      groupId: 'g-work',
      startAt: localTime(2026, 6, 15, 9, 0),
      endAt: localTime(2026, 6, 15, 11, 0),
      tasks: [
        { id: 't1', title: '子任务 1', status: 'completed', order: 0, dueAt: null },
        { id: 't2', title: '子任务 2', status: 'in_progress', order: 1, dueAt: null },
      ],
    })
    const pUngrouped = makePlan({
      id: 'p-ungrouped',
      status: 'completed',
      groupId: null,
      progress: 80,
      progressManualOverride: true,
      tasks: [
        { id: 't3', title: '子任务 3', status: 'todo', order: 0, dueAt: null },
      ],
    })
    const projectPlan: AssignedProjectPlan = {
      id: 'proj-active',
      title: '项目接口联调',
      note: '',
      startAt: localTime(2026, 6, 15, 15, 0),
      endAt: localTime(2026, 6, 15, 17, 0),
      status: 'completed',
      tags: [],
      images: [],
      source: 'project',
      projectId: 'p1',
      projectName: 'ConsiliumOus',
      subProjectId: 's1',
      subProjectName: '后端',
      projectArchived: false,
      progress: 100,
      progressManualOverride: false,
      tasks: [],
      createdAt: 10,
      updatedAt: 10,
    }
    const archivedProjectPlan: AssignedProjectPlan = {
      ...projectPlan,
      id: 'proj-archived',
      projectId: 'p-old',
      projectName: '已归档项目',
      projectArchived: true,
      status: 'not_started',
      progress: 0,
    }

    const all = [pWork, pUngrouped, projectPlan, archivedProjectPlan]

    expect(getPlanSummary(all)).toEqual({
      totalCount: 3,
      pendingCount: 1,
      completedCount: 2,
      cancelledCount: 0,
      completionRate: 67,
    })

    expect(getPlanTaskInsights(all)).toEqual({
      plansWithTasksCount: 2,
      totalTasks: 3,
      todoTasks: 1,
      inProgressTasks: 1,
      completedTasks: 1,
      taskCompletionRate: 33,
      averagePlanProgress: 77,
      manualOverrideCount: 1,
    })

    const groupStats = getPlanGroupInsights(all, groups, now)
    expect(groupStats.map((g) => [g.kind, g.label, g.totalCount, g.overdueCount, g.completionRate])).toEqual([
      ['personal', '工作日常', 1, 1, 0],
      ['personal', '预留分组', 0, 0, 0],
      ['ungrouped', '未分组', 1, 0, 100],
      ['project', 'ConsiliumOus / 后端', 1, 0, 100],
    ])

    expect(getPlanSourceInsights(all)).toEqual([
      {
        source: 'personal',
        label: '个人自建',
        count: 2,
        completedCount: 1,
        pendingCount: 1,
        percentage: 67,
        completionRate: 50,
      },
      {
        source: 'project',
        label: '项目分配',
        count: 1,
        completedCount: 1,
        pendingCount: 0,
        percentage: 33,
        completionRate: 100,
      },
    ])

    expect(formatPlanProgressSummary(pWork)).toBe('进度 50% · 任务 1/2')
    expect(formatPlanProgressSummary(pUngrouped)).toBe('进度 80% · 任务 0/1 · 手动')
  })
})
