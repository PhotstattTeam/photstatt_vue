//个人工作日历与个人甘特图统一时间轴布局、刻度吸附、冲突检测与悬浮提示纯函数
//PRD 6.6 & 6.8：月视图/月区间按天、周视图/周区间按小时、日视图/日区间露出 5 分钟刻度；甘特图不画依赖线与进度填充。

import { PLAN_STATUS_LABELS, type PersonalWorkspacePlan } from '@/types/TodoConstant'
import { isPendingPlan } from './plan'
import { getPlanUrgency } from './plan-urgency'
import {
  addLocalDays,
  FIVE_MINUTES_MS,
  floorToFiveMinutes,
  formatLocalDateKey,
  formatPlanDateTime,
  formatPlanRange,
  getLocalDayStart,
  isValidPlanRange,
  isValidTimestamp,
  ONE_DAY_MS,
  ONE_HOUR_MS,
  overlapsTimeRange,
  padTwoDigits,
} from './time'

//定义日历与甘特图共享的周期视图模式与展示标签
export type ScheduleViewMode = 'month' | 'week' | 'day'

export const CALENDAR_VIEW_MODE_LABELS: Record<ScheduleViewMode, string> = {
  month: '月',
  week: '周',
  day: '日',
}

export const GANTT_ZOOM_MODE_LABELS: Record<ScheduleViewMode, string> = {
  month: '月区间（天）',
  week: '周区间（小时）',
  day: '日区间（5分钟）',
}

export const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const

const MAX_CONFLICT_TITLES_PER_PLAN = 5

//根据紧急度与来源生成日历计划块和甘特条共享的语义配色类名
export function resolveSchedulePlanVisualClasses(
  plan: PersonalWorkspacePlan,
  now: number,
  options: { selected?: boolean } = {},
): string[] {
  const urgency = getPlanUrgency(plan, now)
  const classes: string[] = []
  if (plan.status === 'completed' || plan.status === 'cancelled') {
    classes.push('opacity-60')
  }
  if (urgency === 'overdue') {
    classes.push('border-l-4 border-l-danger bg-danger/12 text-ink')
  } else if (urgency === 'deadline_soon') {
    classes.push('border-l-4 border-l-warning bg-warning/14 text-ink')
  } else if (plan.source === 'project') {
    classes.push('border-l-4 border-l-info bg-info/12 text-ink')
  } else {
    classes.push('border-l-4 border-l-accent bg-accent/12 text-ink')
  }
  if (options.selected) {
    classes.push('ring-2 ring-accent/70 shadow-md')
  }
  return classes
}

//按当日裁剪状态格式化周视图计划卡片的时间段文案（正确处理跨天首日、中间日、末日与精确结束于次日 00:00）
export function formatWeekEventTimeLabel(
  event: Pick<TimeGridEventLayout, 'plan' | 'clippedStart' | 'clippedEnd'> & {
    dayStart?: number
  },
): string {
  if (event.clippedStart && event.clippedEnd) {
    return '全天延续'
  }
  const endsAtNextMidnight =
    typeof event.dayStart === 'number' &&
    Number.isFinite(event.dayStart) &&
    !event.clippedEnd &&
    event.plan.endAt === addLocalDays(event.dayStart, 1)
  const startTime = formatPlanDateTime(event.plan.startAt).slice(11)
  const endTime = endsAtNextMidnight ? '24:00' : formatPlanDateTime(event.plan.endAt).slice(11)
  if (event.clippedStart) {
    return `延续 → ${endTime}`
  }
  if (event.clippedEnd) {
    return `${startTime} → 次日`
  }
  return `${startTime} - ${endTime}`
}

//定义日历与甘特图布局输出数据结构
export interface CalendarDayCell {
  dayStart: number
  nextDayStart: number
  dateKey: string
  dayOfMonth: number
  inCurrentMonth: boolean
  isToday: boolean
}

export interface MonthSpanBar {
  plan: PersonalWorkspacePlan
  weekIndex: number
  startCol: number // 0..6
  spanCols: number // 1..7
  lane: number // 0..N 垂直轨道
  continuesBefore: boolean
  continuesAfter: boolean
}

export interface MonthWeekRow {
  weekIndex: number
  days: CalendarDayCell[]
  bars: MonthSpanBar[]
}

export interface TimeGridEventLayout {
  plan: PersonalWorkspacePlan
  dayStart: number
  topPercent: number
  heightPercent: number
  columnIndex: number
  columnCount: number
  clippedStart: boolean
  clippedEnd: boolean
}

export interface GanttTick {
  timestamp: number
  endTimestamp: number
  label: string
  major: boolean
}

export interface GanttTimelineWindow {
  mode: ScheduleViewMode
  startAt: number
  endAt: number
  durationMs: number
  snapStepMs: number
  ticks: GanttTick[]
  minTrackWidthPx: number
}

export interface GanttBarGeometry {
  visible: boolean
  leftPercent: number
  widthPercent: number
  clippedStart: boolean
  clippedEnd: boolean
}

export type GanttDragKind = 'move' | 'resize-start' | 'resize-end'

//计算指定时间戳所在周一与当月 1 日的本地零点
export function getLocalWeekStart(timestamp: number): number {
  const dayStart = getLocalDayStart(timestamp)
  const dayOfWeek = new Date(dayStart).getDay()
  const offsetFromMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  return addLocalDays(dayStart, offsetFromMonday)
}

export function getLocalMonthStart(timestamp: number): number {
  const date = new Date(timestamp)
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
}

//按月/周/日模式前后翻页并生成顶部周期标题文案
export function shiftScheduleAnchor(
  anchor: number,
  mode: ScheduleViewMode,
  delta: number,
): number {
  const date = new Date(anchor)
  if (mode === 'month') {
    return new Date(date.getFullYear(), date.getMonth() + delta, 1).getTime()
  }
  if (mode === 'week') {
    return addLocalDays(getLocalWeekStart(anchor), delta * 7)
  }
  return addLocalDays(getLocalDayStart(anchor), delta)
}

export function formatScheduleHeading(anchor: number, mode: ScheduleViewMode): string {
  const date = new Date(anchor)
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  if (mode === 'month') {
    return `${year} 年 ${month} 月`
  }
  if (mode === 'week') {
    const start = new Date(getLocalWeekStart(anchor))
    const end = new Date(addLocalDays(start.getTime(), 6))
    return `${formatLocalDateKey(start.getTime())} ~ ${formatLocalDateKey(end.getTime())}`
  }
  const weekdayIndex = date.getDay() === 0 ? 6 : date.getDay() - 1
  return `${formatLocalDateKey(anchor)}（${WEEKDAY_LABELS[weekdayIndex]}）`
}

//构造日历与甘特图共用的计划悬浮提示文案（含时间、来源、状态、冲突与提示）
export function buildSchedulePlanTooltip(
  plan: PersonalWorkspacePlan,
  range: { startAt: number; endAt: number } = plan,
  conflictTitles: readonly string[] = [],
): string {
  const sourceText =
    plan.source === 'project'
      ? `项目分配 · ${[plan.projectName, plan.subProjectName].filter(Boolean).join(' / ')}`
      : '个人自建'
  const lines = [
    plan.title,
    `时间：${formatPlanRange(range.startAt, range.endAt)}`,
    `来源：${sourceText} · 状态：${PLAN_STATUS_LABELS[plan.status]}`,
  ]
  if (conflictTitles.length > 0) {
    lines.push(`时间冲突：与「${conflictTitles.join('、')}」重叠`)
  }
  if (plan.note) {
    lines.push(`提示：${plan.note.slice(0, 120)}`)
  }
  return lines.join('\n')
}

//按视图刻度吸附时间戳（PRD 6.8：日=5分钟、周=整点、月=按天）
export function snapTimestampToGranularity(timestamp: number, mode: ScheduleViewMode): number {
  if (!isValidTimestamp(timestamp)) return floorToFiveMinutes(Date.now())
  if (mode === 'day') {
    return floorToFiveMinutes(timestamp)
  }
  if (mode === 'week') {
    //使用当前时刻的分钟/秒/毫秒差回退整点，避免秋季夏令时重复小时跳回上一个同名小时
    const date = new Date(timestamp)
    return (
      timestamp -
      date.getMinutes() * 60_000 -
      date.getSeconds() * 1000 -
      date.getMilliseconds()
    )
  }
  return getLocalDayStart(timestamp)
}

//点击日历空白时段时生成预填的新建个人计划起止时间
export function buildDraftRangeForSlot(
  slotTimestamp: number,
  mode: ScheduleViewMode,
): { startAt: number; endAt: number } {
  const safeTimestamp = isValidTimestamp(slotTimestamp) ? slotTimestamp : Date.now()
  if (mode === 'month') {
    const dayStart = getLocalDayStart(safeTimestamp)
    const date = new Date(dayStart)
    const startAt = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9, 0, 0, 0).getTime()
    return { startAt, endAt: startAt + ONE_HOUR_MS }
  }
  if (mode === 'week') {
    const startAt = snapTimestampToGranularity(safeTimestamp, 'week')
    return { startAt, endAt: startAt + ONE_HOUR_MS }
  }
  const startAt = snapTimestampToGranularity(safeTimestamp, 'day')
  return { startAt, endAt: startAt + 6 * FIVE_MINUTES_MS }
}
//日视图默认 30 分钟区间，周视图与月视图默认 1 小时区间

//生成指定周起始日连续 7 天的日历单元格数组（供周视图与月视图共用）
function buildWeekDayCells(
  weekStart: number,
  referenceMonth: number,
  todayKey: string,
): CalendarDayCell[] {
  const days: CalendarDayCell[] = []
  for (let i = 0; i < 7; i += 1) {
    const dayStart = addLocalDays(weekStart, i)
    const nextDayStart = addLocalDays(dayStart, 1)
    const date = new Date(dayStart)
    const dateKey = formatLocalDateKey(dayStart)
    days.push({
      dayStart,
      nextDayStart,
      dateKey,
      dayOfMonth: date.getDate(),
      inCurrentMonth: date.getMonth() === referenceMonth,
      isToday: dateKey === todayKey,
    })
  }
  return days
}

//生成周视图 7 天列表（周一至周日）
export function buildWeekDays(anchor: number, todayNow = Date.now()): CalendarDayCell[] {
  const weekStart = getLocalWeekStart(anchor)
  const todayKey = formatLocalDateKey(todayNow)
  const anchorMonth = new Date(anchor).getMonth()
  return buildWeekDayCells(weekStart, anchorMonth, todayKey)
}

//生成月视图 6 周网格并将跨天计划按周切分为连续条（含轨道防重叠）
export function buildMonthGrid(
  anchor: number,
  plans: readonly PersonalWorkspacePlan[],
  todayNow = Date.now(),
): MonthWeekRow[] {
  const monthStart = getLocalMonthStart(anchor)
  const currentMonth = new Date(monthStart).getMonth()
  const gridStart = getLocalWeekStart(monthStart)
  const gridEnd = addLocalDays(gridStart, 42)
  const todayKey = formatLocalDateKey(todayNow)

  //先过滤非法时间区间并按 42 天窗口裁剪一次，避免 6 周循环反复扫描全部历史计划
  const gridPlans = plans.filter(
    (plan) =>
      isValidPlanRange(plan.startAt, plan.endAt) &&
      overlapsTimeRange(plan.startAt, plan.endAt, gridStart, gridEnd),
  )

  const weeks: MonthWeekRow[] = []

  for (let weekIndex = 0; weekIndex < 6; weekIndex += 1) {
    const weekStart = addLocalDays(gridStart, weekIndex * 7)
    const weekEnd = addLocalDays(weekStart, 7)
    const days = buildWeekDayCells(weekStart, currentMonth, todayKey)

    const weekPlans = gridPlans
      .filter((plan) => overlapsTimeRange(plan.startAt, plan.endAt, weekStart, weekEnd))
      .sort((a, b) => a.startAt - b.startAt || b.endAt - a.endAt)

    const laneEndCols: number[] = []
    const bars: MonthSpanBar[] = []

    for (const plan of weekPlans) {
      let startCol = 0
      for (let c = 0; c < 7; c += 1) {
        if (plan.startAt < days[c]!.nextDayStart) {
          startCol = c
          break
        }
      }

      let endCol = 6
      for (let c = 6; c >= 0; c -= 1) {
        if (plan.endAt > days[c]!.dayStart) {
          endCol = c
          break
        }
      }

      const normalizedEndCol = Math.max(startCol, endCol)
      const spanCols = normalizedEndCol - startCol + 1
      let lane = laneEndCols.findIndex((lastEnd) => lastEnd < startCol)
      if (lane < 0) {
        lane = laneEndCols.length
        laneEndCols.push(normalizedEndCol)
      } else {
        laneEndCols[lane] = normalizedEndCol
      }

      bars.push({
        plan,
        weekIndex,
        startCol,
        spanCols,
        lane,
        continuesBefore: plan.startAt < weekStart,
        continuesAfter: plan.endAt > weekEnd,
      })
    }

    weeks.push({ weekIndex, days, bars })
  }

  return weeks
}
//按周一至周日固定生成 6 周网格，切月时外框高度稳定不跳动

//计算某一天纵向时间网格内的计划块定位与重叠分栏（供周视图与日视图共用）
export function buildDayTimeGridEvents(
  dayStart: number,
  plans: readonly PersonalWorkspacePlan[],
  options: { minVisualDurationMs?: number } = {},
): TimeGridEventLayout[] {
  const nextDayStart = addLocalDays(dayStart, 1)
  if (nextDayStart <= dayStart) return []

  const TOTAL_MINUTES = 24 * 60
  const minVisualMinutes = Math.min(
    TOTAL_MINUTES,
    Math.max(5, Math.round((options.minVisualDurationMs ?? FIVE_MINUTES_MS) / 60_000)),
  )

  const overlapping = plans
    .filter(
      (plan) =>
        isValidPlanRange(plan.startAt, plan.endAt) &&
        overlapsTimeRange(plan.startAt, plan.endAt, dayStart, nextDayStart),
    )
    .map((plan) => {
      const clampedStart = Math.max(plan.startAt, dayStart)
      const clampedEnd = Math.min(plan.endAt, nextDayStart)
      //按本地墙钟分钟数 [0, 1440] 映射定位，避免夏令时 23/25 小时切换日中午计划偏离 50%
      const startDate = new Date(clampedStart)
      const endDate = new Date(clampedEnd)
      const rawStartMin =
        clampedStart === dayStart ? 0 : startDate.getHours() * 60 + startDate.getMinutes()
      const rawEndMin =
        clampedEnd === nextDayStart ? TOTAL_MINUTES : endDate.getHours() * 60 + endDate.getMinutes()
      const safeEndMin = Math.max(rawStartMin, rawEndMin)
      const desiredEndMin = Math.max(safeEndMin, rawStartMin + minVisualMinutes)

      //先执行贴底上钳得出最终展示区间，再参与聚类与分栏，防止深夜短计划同列像素重叠
      let visualStartMin = rawStartMin
      let visualEndMin = desiredEndMin
      if (visualEndMin > TOTAL_MINUTES) {
        visualEndMin = TOTAL_MINUTES
        visualStartMin = Math.max(0, TOTAL_MINUTES - Math.max(minVisualMinutes, safeEndMin - rawStartMin))
      }

      return {
        plan,
        visualStartMin,
        visualEndMin,
        clippedStart: plan.startAt < dayStart,
        clippedEnd: plan.endAt > nextDayStart,
      }
    })
    .sort((a, b) => a.visualStartMin - b.visualStartMin || b.visualEndMin - a.visualEndMin)

  if (overlapping.length === 0) return []

  const layouts: TimeGridEventLayout[] = []
  let cluster: typeof overlapping = []
  let clusterEnd = -Infinity

  const flushCluster = (): void => {
    if (cluster.length === 0) return
    const colEnds: number[] = []
    const assigned: Array<{ item: (typeof overlapping)[number]; col: number }> = []

    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.visualStartMin)
      if (col < 0) {
        col = colEnds.length
        colEnds.push(item.visualEndMin)
      } else {
        colEnds[col] = item.visualEndMin
      }
      assigned.push({ item, col })
    }

    const columnCount = Math.max(1, colEnds.length)
    for (const { item, col } of assigned) {
      const topPercent = (item.visualStartMin / TOTAL_MINUTES) * 100
      const heightPercent = Math.min(
        100 - topPercent,
        ((item.visualEndMin - item.visualStartMin) / TOTAL_MINUTES) * 100,
      )
      layouts.push({
        plan: item.plan,
        dayStart,
        topPercent,
        heightPercent,
        columnIndex: col,
        columnCount,
        clippedStart: item.clippedStart,
        clippedEnd: item.clippedEnd,
      })
    }

    cluster = []
    clusterEnd = -Infinity
  }

  for (const item of overlapping) {
    if (cluster.length === 0 || item.visualStartMin < clusterEnd) {
      cluster.push(item)
      clusterEnd = Math.max(clusterEnd, item.visualEndMin)
    } else {
      flushCluster()
      cluster.push(item)
      clusterEnd = item.visualEndMin
    }
  }
  flushCluster()

  return layouts
}
//先按最终视觉展示区间切簇分栏，互不重叠占满整列，深夜贴底短计划也能正确并排两列

//格式化小时与分钟刻度标签，以及由分钟偏移反算当日时间戳
export function formatHourLabel(hour: number): string {
  return `${padTwoDigits(hour)}:00`
}

export function formatMinuteOffsetLabel(dayStart: number, minuteOffset: number): string {
  const target = new Date(resolveDaySlotTimestamp(dayStart, minuteOffset))
  return `${padTwoDigits(target.getHours())}:${padTwoDigits(target.getMinutes())}`
}

export function resolveDaySlotTimestamp(dayStart: number, minuteOffset: number): number {
  const date = new Date(dayStart)
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    Math.floor(minuteOffset / 60),
    minuteOffset % 60,
    0,
    0,
  ).getTime()
}

//按月/周/日区间生成甘特图时间窗口、刻度列表与轨道最小像素宽度
export function buildGanttTimelineWindow(
  anchor: number,
  mode: ScheduleViewMode,
): GanttTimelineWindow {
  if (mode === 'month') {
    const startAt = getLocalMonthStart(anchor)
    const startDate = new Date(startAt)
    const endAt = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 1).getTime()
    const ticks: GanttTick[] = []
    let cursor = startAt
    while (cursor < endAt) {
      const next = addLocalDays(cursor, 1)
      const d = new Date(cursor)
      ticks.push({
        timestamp: cursor,
        endTimestamp: next,
        label: `${d.getDate()}日`,
        major: d.getDay() === 1 || d.getDate() === 1,
      })
      cursor = next
    }
    return {
      mode,
      startAt,
      endAt,
      durationMs: endAt - startAt,
      snapStepMs: ONE_DAY_MS,
      ticks,
      minTrackWidthPx: ticks.length * 44,
    }
  }

  if (mode === 'week') {
    const startAt = getLocalWeekStart(anchor)
    const endAt = addLocalDays(startAt, 7)
    const ticks: GanttTick[] = []
    let cursor = startAt
    while (cursor < endAt) {
      const nextTs = Math.min(cursor + ONE_HOUR_MS, endAt)
      const d = new Date(cursor)
      const hour = d.getHours()
      const dateKey = formatLocalDateKey(cursor).slice(5)
      ticks.push({
        timestamp: cursor,
        endTimestamp: nextTs,
        label: hour === 0 ? `${dateKey} 00:00` : hour % 4 === 0 ? `${padTwoDigits(hour)}:00` : '',
        major: hour === 0,
      })
      cursor = nextTs
    }
    return {
      mode,
      startAt,
      endAt,
      durationMs: endAt - startAt,
      snapStepMs: ONE_HOUR_MS,
      ticks,
      minTrackWidthPx: ticks.length * 16,
    }
  }

  const startAt = getLocalDayStart(anchor)
  const endAt = addLocalDays(startAt, 1)
  const ticks: GanttTick[] = []
  let cursor = startAt
  while (cursor < endAt) {
    const nextTs = Math.min(cursor + FIVE_MINUTES_MS, endAt)
    const d = new Date(cursor)
    const hour = d.getHours()
    const minute = d.getMinutes()
    ticks.push({
      timestamp: cursor,
      endTimestamp: nextTs,
      label:
        minute === 0
          ? `${padTwoDigits(hour)}:00`
          : minute === 30
            ? `${padTwoDigits(hour)}:30`
            : '',
      major: minute === 0,
    })
    cursor = nextTs
  }

  return {
    mode,
    startAt,
    endAt,
    durationMs: endAt - startAt,
    snapStepMs: FIVE_MINUTES_MS,
    ticks,
    minTrackWidthPx: ticks.length * 12,
  }
}

//计算单条计划条在当前甘特窗口内的横向几何位置（严格钳制在 [0, 100%] 轨道内）
export function computeGanttBarGeometry(
  plan: Pick<PersonalWorkspacePlan, 'startAt' | 'endAt'>,
  windowStart: number,
  windowEnd: number,
  options: { minTrackWidthPx?: number; minBarWidthPx?: number } = {},
): GanttBarGeometry {
  const duration = windowEnd - windowStart
  if (duration <= 0 || !overlapsTimeRange(plan.startAt, plan.endAt, windowStart, windowEnd)) {
    return {
      visible: false,
      leftPercent: 0,
      widthPercent: 0,
      clippedStart: false,
      clippedEnd: false,
    }
  }

  const clampedStart = Math.max(plan.startAt, windowStart)
  const clampedEnd = Math.min(plan.endAt, windowEnd)
  const rawLeft = ((clampedStart - windowStart) / duration) * 100
  const rawWidth = ((clampedEnd - clampedStart) / duration) * 100
  const minTrackWidthPx = options.minTrackWidthPx
  const minBarWidthPx = options.minBarWidthPx ?? 24
  const minWidthPercent =
    typeof minTrackWidthPx === 'number' && Number.isFinite(minTrackWidthPx) && minTrackWidthPx > 0
      ? Math.min(100, Math.max(0.6, (minBarWidthPx / minTrackWidthPx) * 100))
      : 0.6
  const widthPercent = Math.min(100, Math.max(minWidthPercent, rawWidth))
  const leftPercent = Math.max(0, Math.min(rawLeft, 100 - widthPercent))

  return {
    visible: true,
    leftPercent,
    widthPercent,
    clippedStart: plan.startAt < windowStart,
    clippedEnd: plan.endAt > windowEnd,
  }
}

//检测时间重叠的活跃计划（排除已完成与已取消），返回每条计划冲突对象标题列表
export function detectPlanOverlaps(
  plans: readonly PersonalWorkspacePlan[],
): Map<string, string[]> {
  const active = plans
    .filter((plan) => isPendingPlan(plan) && isValidPlanRange(plan.startAt, plan.endAt))
    .sort((a, b) => a.startAt - b.startAt || a.endAt - b.endAt)

  const conflicts = new Map<string, string[]>()

  for (let i = 0; i < active.length; i += 1) {
    const a = active[i]!
    for (let j = i + 1; j < active.length; j += 1) {
      const b = active[j]!
      if (b.startAt >= a.endAt) break
      if (overlapsTimeRange(a.startAt, a.endAt, b.startAt, b.endAt)) {
        const listA = conflicts.get(a.id) ?? []
        if (listA.length < MAX_CONFLICT_TITLES_PER_PLAN) listA.push(b.title)
        conflicts.set(a.id, listA)

        const listB = conflicts.get(b.id) ?? []
        if (listB.length < MAX_CONFLICT_TITLES_PER_PLAN) listB.push(a.title)
        conflicts.set(b.id, listB)
      }
    }
  }

  return conflicts
}
//按开始时间排序后遇 b.startAt >= a.endAt 即提前中断内层循环，并限制每条最多记录 5 个冲突标题防止超长提示

//按本地日历天数偏移时间戳并保留原时分秒（避免跨夏令时日发生 1 小时漂移）
function shiftTimestampByLocalDays(timestamp: number, days: number): number {
  const d = new Date(timestamp)
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + days,
    d.getHours(),
    d.getMinutes(),
    d.getSeconds(),
    d.getMilliseconds(),
  ).getTime()
}

//计算甘特图拖拽改期后的新起止时间（按当前区间刻度吸附，确保至少 5 分钟长度）
export function computeDraggedPlanRange(
  plan: Pick<PersonalWorkspacePlan, 'startAt' | 'endAt'>,
  deltaMs: number,
  kind: GanttDragKind,
  mode: ScheduleViewMode,
): { startAt: number; endAt: number } {
  const baseStart = floorToFiveMinutes(plan.startAt)
  const baseEnd = Math.max(baseStart + FIVE_MINUTES_MS, floorToFiveMinutes(plan.endAt))
  if (!Number.isFinite(deltaMs)) {
    return { startAt: baseStart, endAt: baseEnd }
  }

  const shiftPoint = (ts: number): number => {
    if (mode === 'month') {
      const deltaDays = Math.round(deltaMs / ONE_DAY_MS)
      return floorToFiveMinutes(shiftTimestampByLocalDays(ts, deltaDays))
    }
    const stepMs = mode === 'day' ? FIVE_MINUTES_MS : ONE_HOUR_MS
    const snappedDelta = Math.round(deltaMs / stepMs) * stepMs
    return floorToFiveMinutes(ts + snappedDelta)
  }

  if (kind === 'move') {
    const duration = Math.max(FIVE_MINUTES_MS, baseEnd - baseStart)
    if (mode === 'month') {
      const startAt = shiftPoint(baseStart)
      const shiftedEnd = shiftPoint(baseEnd)
      const sameLocalDay = getLocalDayStart(baseStart) === getLocalDayStart(baseEnd)
      //跨春季夏令时跳时若原起点落在不存在小时被顺延，保留原持续时长避免被压缩为 5 分钟
      const endAt =
        shiftedEnd <= startAt || (sameLocalDay && shiftedEnd - startAt < duration)
          ? startAt + duration
          : shiftedEnd
      return { startAt, endAt }
    }
    const startAt = shiftPoint(baseStart)
    return {
      startAt,
      endAt: startAt + duration,
    }
  }

  if (kind === 'resize-start') {
    const nextStart = shiftPoint(baseStart)
    const maxStart = baseEnd - FIVE_MINUTES_MS
    return {
      startAt: Math.min(nextStart, maxStart),
      endAt: baseEnd,
    }
  }

  const nextEnd = shiftPoint(baseEnd)
  const minEnd = baseStart + FIVE_MINUTES_MS
  return {
    startAt: baseStart,
    endAt: Math.max(nextEnd, minEnd),
  }
}
//无论移动还是缩放边界，均强制归整至 5 分钟刻度并拦截结束早于开始的时间倒挂
