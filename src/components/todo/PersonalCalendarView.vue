<script setup lang="ts">
//个人工作日历视图：支持月（按天）、周（按小时）、日（5 分钟刻度）三视图与空白时段新建
//纯网格、刻度吸附与悬浮提示逻辑位于 src/utils/plan-schedule-layout.ts，二期接入项目计划无需改组件结构。

import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { UiText } from 'photstatt-ui'

import { useScheduleNavigation } from '@/composables/use-schedule-navigation'
import {
  PLAN_STATUS_LABELS,
  type PersonalWorkspacePlan,
} from '@/types/TodoConstant'
import {
  buildDayTimeGridEvents,
  buildDraftRangeForSlot,
  buildMonthGrid,
  buildSchedulePlanTooltip,
  buildWeekDays,
  CALENDAR_VIEW_MODE_LABELS,
  formatHourLabel,
  formatWeekEventTimeLabel,
  resolveDaySlotTimestamp,
  WEEKDAY_LABELS,
  type MonthSpanBar,
} from '@/utils/plan-schedule-layout'
import { getPlanUrgency } from '@/utils/plan-urgency'
import { formatPlanRange, getLocalDayStart, padTwoDigits } from '@/utils/time'
import PlanSourceBadge from './PlanSourceBadge.vue'
import ScheduleToolbar from './ScheduleToolbar.vue'

//预计算静态时间轴刻度序列，消除日视图渲染期重复构造 Date 对象
const HOURS = Array.from({ length: 24 }, (_, idx) => idx)
const DAY_FIVE_MIN_SLOTS = Array.from({ length: 24 * 12 }, (_, idx) => {
  const minute = idx * 5
  const hour = Math.floor(minute / 60)
  const rest = minute % 60
  return {
    minute,
    label: `${padTwoDigits(hour)}:${padTwoDigits(rest)}`,
    isHour: rest === 0,
    isHalfHour: rest === 30,
  }
})
const MAX_VISIBLE_MONTH_LANES = 3

//定义日历组件入参、事件与共享周期导航状态
const props = defineProps<{
  plans: readonly PersonalWorkspacePlan[]
  now: number
}>()

const emit = defineEmits<{
  'select-plan': [plan: PersonalWorkspacePlan]
  'create-at': [draft: { startAt: number; endAt: number }]
}>()

const { mode, anchor, heading, handleModeChange, goPrev, goNext, goToday } =
  useScheduleNavigation({
    initialMode: 'month',
    getNow: () => props.now,
  })

const weekScrollRef = ref<HTMLElement | null>(null)
const dayScrollRef = ref<HTMLElement | null>(null)

//派生月/周/日三种视图的网格与事件定位数据（月视图预计算每条轨道与每日隐藏条数，避免模板高频重复过滤）
const monthWeeks = computed(() =>
  buildMonthGrid(anchor.value, props.plans, props.now).map((week) => {
    const lanes: MonthSpanBar[][] = Array.from({ length: MAX_VISIBLE_MONTH_LANES }, () => [])
    const hiddenCounts = Array<number>(7).fill(0)

    for (const bar of week.bars) {
      if (bar.lane < MAX_VISIBLE_MONTH_LANES) {
        lanes[bar.lane]!.push(bar)
      } else {
        const endCol = Math.min(6, bar.startCol + bar.spanCols - 1)
        for (let col = bar.startCol; col <= endCol; col += 1) {
          hiddenCounts[col] = (hiddenCounts[col] ?? 0) + 1
        }
      }
    }

    return {
      ...week,
      lanes,
      hiddenCounts,
    }
  }),
)

const weekDays = computed(() => buildWeekDays(anchor.value, props.now))
const activeDayStart = computed(() => getLocalDayStart(anchor.value))

const weekEventsByDay = computed(() =>
  weekDays.value.map((day) => ({
    day,
    events: buildDayTimeGridEvents(day.dayStart, props.plans, {
      minVisualDurationMs: 30 * 60_000,
    }),
  })),
)

const dayEvents = computed(() =>
  buildDayTimeGridEvents(activeDayStart.value, props.plans, {
    minVisualDurationMs: 15 * 60_000,
  }),
)

//进入周或日视图时自动滚至首条计划前 30 分钟或 08:00，避免白天计划藏在可视区下方
async function scrollTimeGridToRelevantHour(): Promise<void> {
  if (mode.value === 'month') return
  await nextTick()
  const container = mode.value === 'week' ? weekScrollRef.value : dayScrollRef.value
  if (!container || container.scrollHeight <= container.clientHeight) return

  let targetMinutes = 8 * 60
  if (mode.value === 'day' && dayEvents.value.length > 0) {
    const earliestTop = Math.min(...dayEvents.value.map((ev) => ev.topPercent))
    const earliestMinutes = (earliestTop / 100) * 24 * 60
    if (earliestMinutes < targetMinutes) {
      targetMinutes = Math.max(0, earliestMinutes - 30)
    }
  } else if (mode.value === 'week') {
    const allTops = weekEventsByDay.value.flatMap((col) => col.events.map((ev) => ev.topPercent))
    if (allTops.length > 0) {
      const earliestMinutes = (Math.min(...allTops) / 100) * 24 * 60
      if (earliestMinutes < targetMinutes) {
        targetMinutes = Math.max(0, earliestMinutes - 30)
      }
    }
  }

  container.scrollTop = Math.round((targetMinutes / (24 * 60)) * container.scrollHeight)
}

watch([mode, activeDayStart], () => {
  void scrollTimeGridToRelevantHour()
})

onMounted(() => {
  void scrollTimeGridToRelevantHour()
})

function jumpToDay(dayStart: number): void {
  anchor.value = dayStart
  mode.value = 'day'
}

function handleEmptySlotClick(slotTimestamp: number): void {
  emit('create-at', buildDraftRangeForSlot(slotTimestamp, mode.value))
}

//构造计划悬浮提示与来源/紧急度样式类
function buildPlanTooltip(plan: PersonalWorkspacePlan): string {
  return buildSchedulePlanTooltip(plan)
}

function resolvePlanBlockClasses(plan: PersonalWorkspacePlan): string {
  const urgency = getPlanUrgency(plan, props.now)
  const isCompleted = plan.status === 'completed' || plan.status === 'cancelled'
  const base =
    plan.source === 'project'
      ? 'border-accent/70 bg-accent/15 text-ink'
      : 'border-line-strong bg-paper text-ink'
  const urgencyBorder =
    urgency === 'overdue'
      ? 'border-l-4 border-l-danger!'
      : urgency === 'deadline_soon'
        ? 'border-l-4 border-l-warning!'
        : plan.source === 'project'
          ? 'border-l-4 border-l-accent!'
          : 'border-l-4 border-l-ink-solid!'
  return `${base} ${urgencyBorder} ${isCompleted ? 'opacity-65' : ''}`
}
</script>

<template>
  <section class="personal-calendar flex flex-col gap-4" aria-label="个人工作日历">
    <ScheduleToolbar
      :heading="heading"
      :mode="mode"
      :mode-labels="CALENDAR_VIEW_MODE_LABELS"
      @prev="goPrev"
      @today="goToday"
      @next="goNext"
      @update:mode="handleModeChange"
    >
      <template #extra>
        <UiText level="meta" tag="span" class="text-muted!">
          <template v-if="mode === 'month'">刻度：按天 · 点击空白格新建</template>
          <template v-else-if="mode === 'week'">刻度：按小时 · 点击空白时段新建</template>
          <template v-else>刻度：5 分钟 · 点击空白时段新建</template>
        </UiText>
      </template>
    </ScheduleToolbar>

    <!-- 月视图：7 列按天铺格 + 跨天连续条 -->
    <div
      v-if="mode === 'month'"
      class="calendar-month overflow-x-auto border border-line bg-paper"
    >
      <div class="grid min-w-[44rem] grid-cols-7 border-b border-line bg-subtle">
        <div
          v-for="label in WEEKDAY_LABELS"
          :key="label"
          class="ui-type-meta border-r border-line-soft px-2.5 py-2 text-center text-muted last:border-r-0"
        >
          {{ label }}
        </div>
      </div>

      <div class="min-w-[44rem] divide-y divide-line-soft">
        <div
          v-for="week in monthWeeks"
          :key="week.weekIndex"
          class="calendar-month__week relative grid min-h-[7.25rem] grid-cols-7"
        >
          <div
            v-for="(day, colIdx) in week.days"
            :key="day.dateKey"
            class="calendar-month__cell relative flex flex-col justify-between border-r border-line-soft p-1.5 transition-colors duration-120 last:border-r-0 hover:bg-hover/60"
            :class="{
              'bg-subtle/60 text-muted': !day.inCurrentMonth,
              'bg-accent/6': day.isToday,
            }"
          >
            <button
              type="button"
              class="calendar-month__slot absolute inset-0 z-0 cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
              :aria-label="`${day.dateKey}，点击新建个人计划`"
              @click="handleEmptySlotClick(day.dayStart)"
            />
            <div class="pointer-events-none relative z-[1] flex items-center justify-between">
              <button
                type="button"
                class="ui-type-meta pointer-events-auto inline-flex size-6 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-ink hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
                :class="{ 'bg-accent! text-on-dark!': day.isToday }"
                :title="`切换到 ${day.dateKey} 日视图`"
                @click="jumpToDay(day.dayStart)"
              >
                {{ day.dayOfMonth }}
              </button>
              <button
                v-if="(week.hiddenCounts[colIdx] ?? 0) > 0"
                type="button"
                class="ui-type-meta pointer-events-auto cursor-pointer border-0 bg-transparent px-1 py-0 text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
                @click="jumpToDay(day.dayStart)"
              >
                +{{ week.hiddenCounts[colIdx] }}
              </button>
            </div>
          </div>

          <!-- 跨天连续计划条叠层 -->
          <div class="pointer-events-none absolute inset-x-0 top-8 bottom-1 flex flex-col gap-1 px-1">
            <div
              v-for="(laneBars, laneIdx) in week.lanes"
              :key="laneIdx"
              class="grid h-[1.45rem] grid-cols-7 gap-x-1"
            >
              <button
                v-for="bar in laneBars"
                :key="`${bar.plan.id}-${week.weekIndex}`"
                type="button"
                class="calendar-event-bar pointer-events-auto flex h-full min-w-0 cursor-pointer items-center gap-1 overflow-hidden border px-1.5 text-left transition-colors duration-120 hover:border-accent"
                :class="resolvePlanBlockClasses(bar.plan)"
                :style="{
                  gridColumn: `${bar.startCol + 1} / span ${bar.spanCols}`,
                }"
                :title="buildPlanTooltip(bar.plan)"
                @click.stop="emit('select-plan', bar.plan)"
              >
                <span class="ui-type-meta flex-none text-muted">
                  {{ bar.plan.source === 'project' ? '项' : '个' }}
                </span>
                <span
                  class="ui-type-support truncate font-medium text-ink"
                  :class="{ 'line-through': bar.plan.status === 'completed' }"
                >
                  {{ bar.plan.title }}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 周视图：7 列 × 24 小时纵铺 -->
    <div
      v-else-if="mode === 'week'"
      class="calendar-week overflow-x-auto border border-line bg-paper"
    >
      <div class="min-w-[50rem]">
        <div
          class="grid grid-cols-[4rem_repeat(7,minmax(0,1fr))] border-b border-line bg-subtle"
        >
          <div class="ui-type-meta border-r border-line-soft px-2 py-2 text-center text-muted">
            小时
          </div>
          <button
            v-for="(day, idx) in weekDays"
            :key="day.dateKey"
            type="button"
            class="flex cursor-pointer flex-col items-center border-0 border-r border-line-soft bg-transparent px-2 py-1.5 text-center last:border-r-0 hover:bg-hover"
            :class="{ 'bg-accent/10!': day.isToday }"
            @click="jumpToDay(day.dayStart)"
          >
            <span class="ui-type-meta text-muted">{{ WEEKDAY_LABELS[idx] }}</span>
            <span class="ui-type-support font-semibold text-ink">{{ day.dateKey.slice(5) }}</span>
          </button>
        </div>

        <div ref="weekScrollRef" class="max-h-[34rem] overflow-y-auto">
          <div class="grid grid-cols-[4rem_repeat(7,minmax(0,1fr))]">
            <!-- 左侧小时标尺 -->
            <div class="border-r border-line-soft bg-subtle/40">
              <div
                v-for="hour in HOURS"
                :key="hour"
                class="ui-type-meta flex h-12 items-start justify-end border-b border-line-soft pr-2 pt-1 text-muted"
              >
                {{ formatHourLabel(hour) }}
              </div>
            </div>

            <!-- 7 天纵向时段列 -->
            <div
              v-for="column in weekEventsByDay"
              :key="column.day.dateKey"
              class="relative border-r border-line-soft last:border-r-0"
              :class="{ 'bg-accent/4': column.day.isToday }"
            >
              <button
                v-for="hour in HOURS"
                :key="hour"
                type="button"
                class="calendar-week__slot block h-12 w-full cursor-pointer border-0 border-b border-line-soft bg-transparent p-0 text-left hover:bg-hover/70"
                :aria-label="`${column.day.dateKey} ${formatHourLabel(hour)}，点击新建个人计划`"
                @click="handleEmptySlotClick(resolveDaySlotTimestamp(column.day.dayStart, hour * 60))"
              />

              <button
                v-for="ev in column.events"
                :key="ev.plan.id"
                type="button"
                class="calendar-time-event absolute z-[2] flex min-h-[1.5rem] cursor-pointer flex-col gap-0.5 overflow-hidden border px-1.5 text-left transition-colors duration-120 hover:z-[3] hover:border-accent"
                :class="[
                  resolvePlanBlockClasses(ev.plan),
                  ev.heightPercent < 3 ? 'justify-center py-0.5' : 'py-1',
                ]"
                :style="{
                  top: `${ev.topPercent}%`,
                  height: `${ev.heightPercent}%`,
                  left: `calc(${(ev.columnIndex / ev.columnCount) * 100}% + 2px)`,
                  width: `calc(${100 / ev.columnCount}% - 4px)`,
                }"
                :title="buildPlanTooltip(ev.plan)"
                @click.stop="emit('select-plan', ev.plan)"
              >
                <span
                  class="ui-type-support truncate font-semibold text-ink"
                  :class="{ 'line-through': ev.plan.status === 'completed' }"
                >
                  {{ ev.plan.title }}
                </span>
                <span v-if="ev.heightPercent >= 3" class="ui-type-meta truncate text-muted">
                  {{ ev.plan.source === 'project' ? '项目' : '自建' }} ·
                  {{ formatWeekEventTimeLabel(ev) }}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 日视图：唯一露出 5 分钟刻度的单日纵铺视图 -->
    <div v-else class="calendar-day border border-line bg-paper">
      <div class="flex items-center justify-between border-b border-line bg-subtle px-3 py-2">
        <UiText level="meta" tag="span" class="text-muted!">
          单日 5 分钟刻度时间轴（00:00 – 24:00，共 288 格）
        </UiText>
        <UiText level="meta" tag="span" class="text-muted!">
          当日共 {{ dayEvents.length }} 条计划
        </UiText>
      </div>

      <div ref="dayScrollRef" class="max-h-[34rem] overflow-y-auto">
        <div class="grid grid-cols-[4.5rem_minmax(0,1fr)]">
          <!-- 5 分钟刻度标尺（整点与半点显标） -->
          <div class="border-r border-line-soft bg-subtle/40">
            <div
              v-for="slot in DAY_FIVE_MIN_SLOTS"
              :key="slot.minute"
              class="ui-type-meta flex h-[10px] items-start justify-end pr-2 text-muted"
              :class="
                slot.isHour
                  ? 'border-t border-line font-semibold'
                  : slot.isHalfHour
                    ? 'border-t border-line-soft/70'
                    : ''
              "
            >
              <span v-if="slot.isHour || slot.isHalfHour" class="-mt-1.5 text-[10px] leading-none">
                {{ slot.label }}
              </span>
            </div>
          </div>

          <!-- 5 分钟网格交互区 -->
          <div class="relative">
            <button
              v-for="slot in DAY_FIVE_MIN_SLOTS"
              :key="slot.minute"
              type="button"
              class="calendar-day__slot block h-[10px] w-full cursor-pointer border-0 bg-transparent p-0 text-left hover:bg-accent/15"
              :class="
                slot.isHour
                  ? 'border-t border-line'
                  : slot.isHalfHour
                    ? 'border-t border-line-soft'
                    : 'border-t border-line-soft/25'
              "
              :aria-label="`${slot.label}，点击新建个人计划`"
              @click="handleEmptySlotClick(resolveDaySlotTimestamp(activeDayStart, slot.minute))"
            />

            <button
              v-for="ev in dayEvents"
              :key="ev.plan.id"
              type="button"
              class="calendar-day-event absolute z-[2] flex min-h-[1.75rem] cursor-pointer flex-col gap-1 overflow-hidden border text-left transition-colors duration-120 hover:z-[3] hover:border-accent"
              :class="[
                resolvePlanBlockClasses(ev.plan),
                ev.heightPercent < 1.5 ? 'justify-center px-2 py-0.5' : 'px-2.5 py-1.5',
              ]"
              :style="{
                top: `${ev.topPercent}%`,
                height: `${ev.heightPercent}%`,
                left: `calc(${(ev.columnIndex / ev.columnCount) * 100}% + 4px)`,
                width: `calc(${100 / ev.columnCount}% - 8px)`,
              }"
              :title="buildPlanTooltip(ev.plan)"
              @click.stop="emit('select-plan', ev.plan)"
            >
              <div class="flex flex-wrap items-center gap-1.5">
                <span
                  class="ui-type-support truncate font-semibold text-ink"
                  :class="{ 'line-through': ev.plan.status === 'completed' }"
                >
                  {{ ev.plan.title }}
                </span>
                <PlanSourceBadge
                  :source="ev.plan.source"
                  :project-name="ev.plan.source === 'project' ? ev.plan.projectName : undefined"
                  compact
                />
              </div>
              <span v-if="ev.heightPercent >= 1.5" class="ui-type-meta text-muted">
                {{ formatPlanRange(ev.plan.startAt, ev.plan.endAt) }} ·
                {{ PLAN_STATUS_LABELS[ev.plan.status] }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
