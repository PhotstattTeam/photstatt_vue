//个人工作日历与个人甘特图统一时间轴布局、刻度吸附与冲突检测单元测试
//合并覆盖月/周/日日历网格、甘特窗口刻度、重叠冲突检测、拖拽吸附与悬浮提示生成。

import { describe, expect, it } from 'vitest'

import type { PersonalPlan } from '@/types/TodoConstant'
import {
  buildDayTimeGridEvents,
  buildDraftRangeForSlot,
  buildGanttTimelineWindow,
  buildMonthGrid,
  buildSchedulePlanTooltip,
  buildWeekDays,
  computeDraggedPlanRange,
  computeGanttBarGeometry,
  detectPlanOverlaps,
  formatWeekEventTimeLabel,
  shiftScheduleAnchor,
  snapTimestampToGranularity,
} from '../plan-schedule-layout'
import { FIVE_MINUTES_MS } from '../time'

//构造测试用个人计划对象
function makePlan(
  id: string,
  startAt: number,
  endAt: number,
  overrides: Partial<PersonalPlan> = {},
): PersonalPlan {
  return {
    id,
    title: `计划 ${id}`,
    note: '',
    startAt,
    endAt,
    status: 'in_progress',
    tags: [],
    images: [],
    source: 'personal',
    groupId: null,
    progress: 0,
    progressManualOverride: false,
    tasks: [],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  }
}

describe('plan-schedule-layout', () => {
  it('snaps timestamps and builds empty-slot draft ranges for day/week/month modes', () => {
    const raw = new Date(2026, 6, 15, 10, 23, 45).getTime()

    expect(snapTimestampToGranularity(raw, 'day')).toBe(
      new Date(2026, 6, 15, 10, 20, 0).getTime(),
    )
    expect(snapTimestampToGranularity(raw, 'week')).toBe(
      new Date(2026, 6, 15, 10, 0, 0).getTime(),
    )
    expect(snapTimestampToGranularity(raw, 'month')).toBe(
      new Date(2026, 6, 15, 0, 0, 0).getTime(),
    )

    const ts = new Date(2026, 6, 15, 14, 17).getTime()
    expect(buildDraftRangeForSlot(ts, 'month')).toEqual({
      startAt: new Date(2026, 6, 15, 9, 0).getTime(),
      endAt: new Date(2026, 6, 15, 10, 0).getTime(),
    })
    expect(buildDraftRangeForSlot(ts, 'week')).toEqual({
      startAt: new Date(2026, 6, 15, 14, 0).getTime(),
      endAt: new Date(2026, 6, 15, 15, 0).getTime(),
    })
    expect(buildDraftRangeForSlot(ts, 'day')).toEqual({
      startAt: new Date(2026, 6, 15, 14, 15).getTime(),
      endAt: new Date(2026, 6, 15, 14, 45).getTime(),
    })
  })

  it('lays out month multi-day bars and splits overlapping day/week events into columns', () => {
    const anchor = new Date(2026, 6, 1).getTime()
    const multiDay = makePlan(
      'multi',
      new Date(2026, 6, 1, 9, 0).getTime(),
      new Date(2026, 6, 3, 18, 0).getTime(),
    )
    const overlap = makePlan(
      'overlap',
      new Date(2026, 6, 2, 10, 0).getTime(),
      new Date(2026, 6, 2, 12, 0).getTime(),
    )

    const weeks = buildMonthGrid(anchor, [multiDay, overlap], anchor)
    expect(weeks).toHaveLength(6)
    expect(weeks[0]!.bars[0]).toMatchObject({ startCol: 2, spanCols: 3, lane: 0 })
    expect(weeks[0]!.bars[1]).toMatchObject({ startCol: 3, spanCols: 1, lane: 1 })

    const dayStart = new Date(2026, 6, 15, 0, 0).getTime()
    const a = makePlan(
      'a',
      new Date(2026, 6, 15, 9, 0).getTime(),
      new Date(2026, 6, 15, 11, 0).getTime(),
    )
    const b = makePlan(
      'b',
      new Date(2026, 6, 15, 10, 0).getTime(),
      new Date(2026, 6, 15, 12, 0).getTime(),
    )
    const c = makePlan(
      'c',
      new Date(2026, 6, 15, 14, 0).getTime(),
      new Date(2026, 6, 15, 15, 0).getTime(),
    )

    const layouts = buildDayTimeGridEvents(dayStart, [a, b, c])
    expect(layouts.map((l) => [l.columnIndex, l.columnCount])).toEqual([
      [0, 2],
      [1, 2],
      [0, 1],
    ])
    expect(buildWeekDays(dayStart, dayStart)).toHaveLength(7)
    expect(new Date(shiftScheduleAnchor(dayStart, 'month', 1)).getMonth()).toBe(7)
  })

  it('builds gantt timeline windows, bar geometry, overlap detection, drag snapping, and tooltips', () => {
    const anchor = new Date(2026, 6, 15, 10, 0).getTime()
    expect(buildGanttTimelineWindow(anchor, 'month').ticks).toHaveLength(31)
    expect(buildGanttTimelineWindow(anchor, 'week').ticks).toHaveLength(7 * 24)
    expect(buildGanttTimelineWindow(anchor, 'day').ticks).toHaveLength(24 * 12)

    const dayStart = new Date(2026, 6, 15, 0, 0).getTime()
    const dayEnd = new Date(2026, 6, 16, 0, 0).getTime()
    const bar = computeGanttBarGeometry(
      {
        startAt: new Date(2026, 6, 15, 6, 0).getTime(),
        endAt: new Date(2026, 6, 15, 12, 0).getTime(),
      },
      dayStart,
      dayEnd,
    )
    expect(bar.visible).toBe(true)
    expect(bar.leftPercent).toBeCloseTo(25, 2)
    expect(bar.widthPercent).toBeCloseTo(25, 2)

    const p1 = makePlan(
      '1',
      new Date(2026, 6, 15, 9, 0).getTime(),
      new Date(2026, 6, 15, 11, 0).getTime(),
      { title: '晨会' },
    )
    const p2 = makePlan(
      '2',
      new Date(2026, 6, 15, 10, 0).getTime(),
      new Date(2026, 6, 15, 12, 0).getTime(),
      { title: '代码评审' },
    )
    const pDone = makePlan(
      '3',
      new Date(2026, 6, 15, 10, 0).getTime(),
      new Date(2026, 6, 15, 11, 0).getTime(),
      { title: '已完成项', status: 'completed' },
    )
    const overlaps = detectPlanOverlaps([p1, p2, pDone])
    expect(overlaps.get('1')).toEqual(['代码评审'])
    expect(overlaps.get('2')).toEqual(['晨会'])
    expect(overlaps.has('3')).toBe(false)

    const movedDay = computeDraggedPlanRange(p1, 12 * 60_000, 'move', 'day')
    expect(movedDay.startAt).toBe(new Date(2026, 6, 15, 9, 10).getTime())
    const shrunk = computeDraggedPlanRange(p1, -180 * 60_000, 'resize-end', 'day')
    expect(shrunk.endAt).toBe(p1.startAt + FIVE_MINUTES_MS)

    const tooltip = buildSchedulePlanTooltip(p1, p1, ['代码评审'])
    expect(tooltip).toContain('晨会')
    expect(tooltip).toContain('时间冲突：与「代码评审」重叠')
  })

  it('clamps near-edge gantt bars and day events within 100%, formats multi-day week labels, and guards NaN drag deltas', () => {
    const monthStart = new Date(2026, 6, 1, 0, 0).getTime()
    const monthEnd = new Date(2026, 7, 1, 0, 0).getTime()
    const edgeBar = computeGanttBarGeometry(
      {
        startAt: new Date(2026, 6, 31, 23, 55).getTime(),
        endAt: monthEnd,
      },
      monthStart,
      monthEnd,
    )
    expect(edgeBar.visible).toBe(true)
    expect(edgeBar.leftPercent + edgeBar.widthPercent).toBeLessThanOrEqual(100.0001)

    const dayStart = new Date(2026, 6, 15, 0, 0).getTime()
    const latePlan = makePlan(
      'late',
      new Date(2026, 6, 15, 23, 58).getTime(),
      new Date(2026, 6, 16, 0, 0).getTime(),
    )
    const dayLayouts = buildDayTimeGridEvents(dayStart, [latePlan])
    expect(dayLayouts).toHaveLength(1)
    expect(dayLayouts[0]!.topPercent + dayLayouts[0]!.heightPercent).toBeLessThanOrEqual(100.0001)

    const multiDay = makePlan(
      'span',
      new Date(2026, 6, 14, 9, 0).getTime(),
      new Date(2026, 6, 16, 18, 0).getTime(),
    )
    expect(
      formatWeekEventTimeLabel({ plan: multiDay, clippedStart: false, clippedEnd: true }),
    ).toBe('09:00 → 次日')
    expect(
      formatWeekEventTimeLabel({ plan: multiDay, clippedStart: true, clippedEnd: true }),
    ).toBe('全天延续')
    expect(
      formatWeekEventTimeLabel({ plan: multiDay, clippedStart: true, clippedEnd: false }),
    ).toBe('延续 → 18:00')

    const nanDrag = computeDraggedPlanRange(multiDay, Number.NaN, 'move', 'day')
    expect(nanDrag.startAt).toBe(multiDay.startAt)
    expect(nanDrag.endAt).toBe(multiDay.endAt)
  })

  it('splits adjacent short events by minVisualDurationMs, formats next-midnight as 24:00, and clamps pixel-min gantt bars', () => {
    const dayStart = new Date(2026, 6, 15, 0, 0).getTime()
    const nextDayStart = new Date(2026, 6, 16, 0, 0).getTime()

    const shortA = makePlan(
      'short-a',
      new Date(2026, 6, 15, 9, 0).getTime(),
      new Date(2026, 6, 15, 9, 15).getTime(),
    )
    const shortB = makePlan(
      'short-b',
      new Date(2026, 6, 15, 9, 15).getTime(),
      new Date(2026, 6, 15, 9, 30).getTime(),
    )
    const weekLayouts = buildDayTimeGridEvents(dayStart, [shortA, shortB], {
      minVisualDurationMs: 30 * 60_000,
    })
    expect(weekLayouts.map((l) => [l.columnIndex, l.columnCount])).toEqual([
      [0, 2],
      [1, 2],
    ])

    const midnightPlan = makePlan(
      'mid',
      new Date(2026, 6, 15, 9, 0).getTime(),
      nextDayStart,
    )
    expect(
      formatWeekEventTimeLabel({
        plan: midnightPlan,
        dayStart,
        clippedStart: false,
        clippedEnd: false,
      }),
    ).toBe('09:00 - 24:00')

    const monthStart = new Date(2026, 6, 1, 0, 0).getTime()
    const monthEnd = new Date(2026, 7, 1, 0, 0).getTime()
    const shortEndBar = computeGanttBarGeometry(
      {
        startAt: new Date(2026, 6, 31, 22, 0).getTime(),
        endAt: new Date(2026, 6, 31, 23, 0).getTime(),
      },
      monthStart,
      monthEnd,
      { minTrackWidthPx: 1364, minBarWidthPx: 24 },
    )
    expect((shortEndBar.widthPercent / 100) * 1364).toBeGreaterThanOrEqual(23.99)
    expect(shortEndBar.leftPercent + shortEndBar.widthPercent).toBeLessThanOrEqual(100.0001)
  })
})
