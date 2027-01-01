<script setup lang="ts">
//个人甘特图视图：按计划组分组展示时间排布、冲突标注与个人计划拖拽改期（项目计划禁止拖动改期并给出提示）
//严守 PRD 2.6：不画计划依赖连线、关键路径与条内进度填充。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { UiEmpty, UiTag, UiText } from 'photstatt-ui'

import { useScheduleNavigation } from '@/composables/use-schedule-navigation'
import { PLAN_STATUS_LABELS, type PersonalWorkspacePlan } from '@/types/TodoConstant'
import type { WorkspaceGroupBucket } from '@/utils/plan-filter'
import {
  buildGanttTimelineWindow,
  buildSchedulePlanTooltip,
  computeDraggedPlanRange,
  computeGanttBarGeometry,
  detectPlanOverlaps,
  GANTT_ZOOM_MODE_LABELS,
  type GanttBarGeometry,
  type GanttDragKind,
} from '@/utils/plan-schedule-layout'
import { getPlanUrgency } from '@/utils/plan-urgency'
import { formatPlanRange } from '@/utils/time'
import PlanGroupHeader from './PlanGroupHeader.vue'
import PlanSourceBadge from './PlanSourceBadge.vue'
import ScheduleToolbar from './ScheduleToolbar.vue'

//定义拖拽会话与项目计划拖曳检测状态结构
interface DragSession {
  plan: PersonalWorkspacePlan
  kind: GanttDragKind
  pointerId: number | null
  captureEl: HTMLElement | null
  startClientX: number
  trackWidthPx: number
  previewStartAt: number
  previewEndAt: number
  moved: boolean
}

interface ProjectDragWatch {
  plan: PersonalWorkspacePlan
  pointerId: number | null
  captureEl: HTMLElement | null
  startClientX: number
}

interface GanttBarViewModel {
  geometry: GanttBarGeometry
  barWidthPx: number
  isCompact: boolean
  showResizeHandles: boolean
  classes: string
  tooltip: string
}

const props = defineProps<{
  buckets: readonly WorkspaceGroupBucket[]
  collapsedGroupIds: ReadonlySet<string>
  now: number
}>()

const emit = defineEmits<{
  'select-plan': [plan: PersonalWorkspacePlan]
  'reschedule-plan': [payload: { plan: PersonalWorkspacePlan; startAt: number; endAt: number }]
  'project-drag-blocked': [plan: PersonalWorkspacePlan]
  'toggle-group-collapse': [groupId: string]
  'move-virtual-group': [payload: { groupId: string; direction: 'up' | 'down' }]
}>()

//共享周期导航状态与拖拽会话状态
const { mode, anchor, heading, handleModeChange, goPrev, goNext, goToday } =
  useScheduleNavigation({
    initialMode: 'week',
    getNow: () => props.now,
  })

const dragSession = ref<DragSession | null>(null)
let projectDragWatch: ProjectDragWatch | null = null
let suppressNextClickPlanId: string | null = null
let suppressClickTimer: number | null = null

//派生时间轴窗口、背景刻度网格样式、活跃时段重叠冲突表与预计算条形视图模型
const timeline = computed(() => buildGanttTimelineWindow(anchor.value, mode.value))
//按实际非空刻度标签动态分组累加 span，避免夏令时 23/25 小时切换日后固定步长出现空白表头
const headerTicks = computed(() => {
  const ticks = timeline.value.ticks
  if (mode.value === 'month') {
    return ticks.map((tick) => ({
      timestamp: tick.timestamp,
      label: tick.label,
      major: tick.major,
      span: 1,
    }))
  }
  const groups: Array<{ timestamp: number; label: string; major: boolean; span: number }> = []
  for (const tick of ticks) {
    if (tick.label || groups.length === 0) {
      groups.push({
        timestamp: tick.timestamp,
        label: mode.value === 'week' && tick.major ? tick.label.replace(/\s+00:00$/, '') : tick.label,
        major: tick.major,
        span: 1,
      })
    } else {
      groups[groups.length - 1]!.span += 1
    }
  }
  return groups
})
const trackGridStyle = computed(() => {
  const count = Math.max(1, timeline.value.ticks.length)
  return {
    backgroundImage:
      'linear-gradient(to right, color-mix(in srgb, var(--ui-color-line-soft) 55%, transparent) 1px, transparent 1px)',
    backgroundSize: `${100 / count}% 100%`,
  }
})

const allVisiblePlans = computed(() => props.buckets.flatMap((bucket) => bucket.plans))
const overlapMap = computed(() => detectPlanOverlaps(allVisiblePlans.value))
const virtualBuckets = computed(() => props.buckets.filter((bucket) => bucket.kind === 'project'))

function resolveBarClasses(plan: PersonalWorkspacePlan): string {
  const hasConflict = overlapMap.value.has(plan.id)
  const urgency = getPlanUrgency(plan, props.now)
  const isMuted = plan.status === 'completed' || plan.status === 'cancelled'
  const isDragging = dragSession.value?.plan.id === plan.id

  const sourceStyle =
    plan.source === 'project'
      ? 'border-accent bg-accent/18 cursor-not-allowed'
      : 'border-line-strong bg-paper cursor-grab active:cursor-grabbing'

  const borderIndicator = hasConflict
    ? 'border-l-4 border-l-danger! ring-1 ring-danger/50'
    : urgency === 'overdue'
      ? 'border-l-4 border-l-danger!'
      : urgency === 'deadline_soon'
        ? 'border-l-4 border-l-warning!'
        : plan.source === 'project'
          ? 'border-l-4 border-l-accent!'
          : 'border-l-4 border-l-ink-solid!'

  return `${sourceStyle} ${borderIndicator} ${isMuted ? 'opacity-65' : ''} ${isDragging ? 'z-[5] shadow-md' : ''}`
}

//预计算每条可见计划的条形几何、样式与提示，避免模板单次渲染重复计算 3 次
const barViewMap = computed(() => {
  const map = new Map<string, GanttBarViewModel>()
  const session = dragSession.value
  const { startAt: winStart, endAt: winEnd, minTrackWidthPx } = timeline.value

  for (const plan of allVisiblePlans.value) {
    const range =
      session && session.plan.id === plan.id
        ? { startAt: session.previewStartAt, endAt: session.previewEndAt }
        : { startAt: plan.startAt, endAt: plan.endAt }
    const geometry = computeGanttBarGeometry(range, winStart, winEnd, {
      minTrackWidthPx,
      minBarWidthPx: 24,
    })
    const barWidthPx = (geometry.widthPercent / 100) * minTrackWidthPx
    const isCompact = barWidthPx < 36
    const showResizeHandles = plan.source === 'personal' && barWidthPx >= 36
    map.set(plan.id, {
      geometry,
      barWidthPx,
      isCompact,
      showResizeHandles,
      classes: resolveBarClasses(plan),
      tooltip: buildSchedulePlanTooltip(plan, range, overlapMap.value.get(plan.id) ?? []),
    })
  }
  return map
})

function scheduleSuppressClickReset(planId: string): void {
  suppressNextClickPlanId = planId
  if (suppressClickTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(suppressClickTimer)
  }
  if (typeof window !== 'undefined') {
    suppressClickTimer = window.setTimeout(() => {
      suppressNextClickPlanId = null
      suppressClickTimer = null
    }, 80)
  }
}

//判断指针事件是否属于当前拖拽会话（兼容无 pointerId 的合成事件）
function matchesActivePointer(expected: number | null, actual: unknown): boolean {
  if (expected === null || typeof actual !== 'number') return true
  return expected === actual
}

//安全释放指针捕获，兼容非捕获或已断开节点
function releaseActivePointerCapture(): void {
  const active = dragSession.value ?? projectDragWatch
  if (!active?.captureEl || active.pointerId === null) return
  try {
    if (active.captureEl.hasPointerCapture?.(active.pointerId)) {
      active.captureEl.releasePointerCapture(active.pointerId)
    }
  } catch {
    //忽略非活跃指针捕获释放异常
  }
}

//管理拖拽改期的全局指针监听注册、移动预览、提交与取消清理
function detachDragListeners(): void {
  releaseActivePointerCapture()
  if (typeof window === 'undefined') return
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerup', handlePointerUp)
  window.removeEventListener('pointercancel', handlePointerCancel)
  window.removeEventListener('keydown', handleDragKeydown)
  window.removeEventListener('blur', cancelDrag)
}

function cancelDrag(): void {
  detachDragListeners()
  dragSession.value = null
  projectDragWatch = null
}

function handleDragKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    if (dragSession.value?.moved) {
      scheduleSuppressClickReset(dragSession.value.plan.id)
    }
    cancelDrag()
  }
}

function handlePointerMove(event: PointerEvent): void {
  if (projectDragWatch) {
    if (!matchesActivePointer(projectDragWatch.pointerId, event.pointerId)) return
    if (Math.abs(event.clientX - projectDragWatch.startClientX) >= 4) {
      const blockedPlan = projectDragWatch.plan
      cancelDrag()
      scheduleSuppressClickReset(blockedPlan.id)
      emit('project-drag-blocked', blockedPlan)
    }
    return
  }

  const session = dragSession.value
  if (!session || !matchesActivePointer(session.pointerId, event.pointerId) || session.trackWidthPx <= 0) return

  const deltaPx = event.clientX - session.startClientX
  if (!session.moved && Math.abs(deltaPx) < 4) return

  const deltaMs = (deltaPx / session.trackWidthPx) * timeline.value.durationMs
  const nextRange = computeDraggedPlanRange(session.plan, deltaMs, session.kind, mode.value)

  //吸附后区间未变化时不更新响应式会话，避免每移动 1px 重建全量计划几何
  if (
    session.moved &&
    nextRange.startAt === session.previewStartAt &&
    nextRange.endAt === session.previewEndAt
  ) {
    return
  }

  dragSession.value = {
    ...session,
    moved: true,
    previewStartAt: nextRange.startAt,
    previewEndAt: nextRange.endAt,
  }
}

function handlePointerUp(event: PointerEvent): void {
  if (projectDragWatch) {
    if (!matchesActivePointer(projectDragWatch.pointerId, event.pointerId)) return
    cancelDrag()
    return
  }

  const session = dragSession.value
  if (session && !matchesActivePointer(session.pointerId, event.pointerId)) return
  detachDragListeners()
  dragSession.value = null

  if (!session || !session.moved) return

  scheduleSuppressClickReset(session.plan.id)

  if (
    session.previewStartAt !== session.plan.startAt ||
    session.previewEndAt !== session.plan.endAt
  ) {
    emit('reschedule-plan', {
      plan: session.plan,
      startAt: session.previewStartAt,
      endAt: session.previewEndAt,
    })
  }
}

function handlePointerCancel(event: PointerEvent): void {
  const active = dragSession.value ?? projectDragWatch
  if (active && !matchesActivePointer(active.pointerId, event.pointerId)) return
  cancelDrag()
}

function capturePointerSafely(el: HTMLElement | null, pointerId: number | null): void {
  if (!el || pointerId === null || typeof el.setPointerCapture !== 'function') return
  try {
    el.setPointerCapture(pointerId)
  } catch {
    //忽略合成事件或不支持指针捕获的环境异常
  }
}

function startBarDrag(
  event: PointerEvent,
  plan: PersonalWorkspacePlan,
  kind: GanttDragKind,
): void {
  if (event.button !== 0) return

  const captureEl = event.currentTarget as HTMLElement | null
  const pointerId = typeof event.pointerId === 'number' ? event.pointerId : null

  //PRD 6.5 US-ME-05：项目计划仅在确认为拖拽（位移 >= 4px）时拦截并提示，允许正常单击打开详情
  if (plan.source === 'project') {
    cancelDrag()
    projectDragWatch = {
      plan,
      pointerId,
      captureEl,
      startClientX: event.clientX,
    }
    capturePointerSafely(captureEl, pointerId)
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerCancel)
    window.addEventListener('blur', cancelDrag)
    return
  }

  const trackEl = captureEl?.closest('.gantt-track-lane') as HTMLElement | null
  const trackWidthPx = trackEl?.getBoundingClientRect().width ?? 0
  if (trackWidthPx <= 0) return

  event.preventDefault()
  cancelDrag()
  dragSession.value = {
    plan,
    kind,
    pointerId,
    captureEl,
    startClientX: event.clientX,
    trackWidthPx,
    previewStartAt: plan.startAt,
    previewEndAt: plan.endAt,
    moved: false,
  }
  capturePointerSafely(captureEl, pointerId)

  window.addEventListener('pointermove', handlePointerMove)
  window.addEventListener('pointerup', handlePointerUp)
  window.addEventListener('pointercancel', handlePointerCancel)
  window.addEventListener('keydown', handleDragKeydown)
  window.addEventListener('blur', cancelDrag)
}

function handleBarClick(plan: PersonalWorkspacePlan): void {
  if (suppressNextClickPlanId === plan.id) {
    suppressNextClickPlanId = null
    return
  }
  emit('select-plan', plan)
}
//拖拽结束后通过 suppressNextClickPlanId 拦截紧随其后的合成 click，避免松手误弹编辑抽屉

//切换缩放、翻页或拖拽目标被外部移除/改期/折叠时主动取消未结束拖拽
watch([mode, anchor], () => {
  cancelDrag()
})

watch(
  [() => props.buckets, () => props.collapsedGroupIds],
  ([buckets, collapsed]) => {
    const session = dragSession.value
    if (!session) return
    const ownerBucket = buckets.find((bucket) =>
      bucket.plans.some((plan) => plan.id === session.plan.id),
    )
    if (!ownerBucket || collapsed.has(ownerBucket.id)) {
      cancelDrag()
      return
    }
    const latestPlan = ownerBucket.plans.find((plan) => plan.id === session.plan.id)
    if (
      !latestPlan ||
      latestPlan.startAt !== session.plan.startAt ||
      latestPlan.endAt !== session.plan.endAt
    ) {
      cancelDrag()
    }
  },
)

//判断虚拟项目计划组边界位置，并在组件卸载时清理残留拖拽监听与定时器
function isVirtualFirst(bucketId: string): boolean {
  return virtualBuckets.value[0]?.id === bucketId
}

function isVirtualLast(bucketId: string): boolean {
  const list = virtualBuckets.value
  return list[list.length - 1]?.id === bucketId
}

onBeforeUnmount(() => {
  cancelDrag()
  if (suppressClickTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(suppressClickTimer)
    suppressClickTimer = null
  }
})
</script>

<template>
  <section class="personal-gantt flex flex-col gap-4" aria-label="个人甘特图">
    <ScheduleToolbar
      :heading="heading"
      :mode="mode"
      :mode-labels="GANTT_ZOOM_MODE_LABELS"
      @prev="goPrev"
      @today="goToday"
      @next="goNext"
      @update:mode="handleModeChange"
    >
      <template #extra>
        <UiTag v-if="overlapMap.size > 0" type="error" size="small">
          检测到 {{ overlapMap.size }} 条时段重叠计划
        </UiTag>
      </template>
    </ScheduleToolbar>

    <div
      v-if="dragSession?.moved"
      class="ui-type-meta pointer-events-none fixed bottom-5 left-1/2 z-[var(--ui-z-header)] -translate-x-1/2 whitespace-nowrap border border-accent bg-paper px-3.5 py-2 text-accent shadow-lg"
      role="status"
      aria-live="polite"
    >
      正在调整「{{ dragSession.plan.title }}」：{{
        formatPlanRange(dragSession.previewStartAt, dragSession.previewEndAt)
      }}（按 Esc 取消）
    </div>

    <UiEmpty
      v-if="buckets.length === 0"
      size="small"
      description="当前筛选条件下没有可展示的计划。"
    />

    <div v-else class="gantt-board overflow-x-auto border border-line bg-paper">
      <div :style="{ minWidth: `${240 + timeline.minTrackWidthPx}px` }">
        <!-- 表头：左侧分组栏 + 右侧时间轴刻度 -->
        <div
          class="grid border-b border-line bg-subtle"
          :style="{ gridTemplateColumns: `15rem minmax(${timeline.minTrackWidthPx}px, 1fr)` }"
        >
          <div
            class="ui-type-meta sticky left-0 z-[3] border-r border-line bg-subtle px-3 py-2 text-muted"
          >
            计划组 / 计划
          </div>
          <div
            class="grid"
            :style="{ gridTemplateColumns: `repeat(${timeline.ticks.length}, minmax(0, 1fr))` }"
          >
            <div
              v-for="(tick, tickIndex) in headerTicks"
              :key="tick.timestamp"
              class="ui-type-meta truncate border-r border-line-soft/70 px-1 py-2 text-center text-[10px] text-muted last:border-r-0"
              :class="{
                'border-l border-l-line! font-semibold text-ink!': tick.major && tickIndex > 0,
                'font-semibold text-ink!': tick.major && tickIndex === 0,
              }"
              :style="{ gridColumn: `span ${tick.span} / span ${tick.span}` }"
            >
              {{ tick.label }}
            </div>
          </div>
        </div>

        <!-- 按计划组渲染分组头与计划行 -->
        <div v-for="bucket in buckets" :key="bucket.id" class="border-b border-line-soft last:border-b-0">
          <div
            class="grid bg-subtle/60"
            :style="{ gridTemplateColumns: `15rem minmax(${timeline.minTrackWidthPx}px, 1fr)` }"
          >
            <div
              class="sticky left-0 z-[2] flex items-center justify-between gap-2 border-r border-line bg-subtle/90 px-3 py-2"
            >
              <PlanGroupHeader
                :bucket="bucket"
                :count="bucket.plans.length"
                :collapsed="collapsedGroupIds.has(bucket.id)"
                :is-virtual-first="isVirtualFirst(bucket.id)"
                :is-virtual-last="isVirtualLast(bucket.id)"
                compact
                @toggle-collapse="emit('toggle-group-collapse', $event)"
                @move-virtual="emit('move-virtual-group', $event)"
              />
            </div>

            <div class="flex items-center px-3 py-1.5">
              <UiText v-if="bucket.subtitle" level="meta" tag="span" class="text-muted!">
                {{ bucket.subtitle }}
              </UiText>
            </div>
          </div>

          <template v-if="!collapsedGroupIds.has(bucket.id)">
            <div
              v-for="plan in bucket.plans"
              :key="plan.id"
              class="gantt-plan-row grid border-t border-line-soft"
              :style="{ gridTemplateColumns: `15rem minmax(${timeline.minTrackWidthPx}px, 1fr)` }"
            >
              <!-- 左侧计划名与来源标识 -->
              <button
                type="button"
                class="sticky left-0 z-[2] flex min-w-0 cursor-pointer flex-col gap-1 border-0 border-r border-line bg-paper px-3 py-2 text-left hover:bg-hover"
                @click="emit('select-plan', plan)"
              >
                <div class="flex items-center gap-1.5">
                  <span
                    class="ui-type-support truncate font-medium text-ink"
                    :class="{ 'line-through text-muted!': plan.status === 'completed' }"
                  >
                    {{ plan.title }}
                  </span>
                  <UiTag v-if="overlapMap.has(plan.id)" type="error" size="small">冲突</UiTag>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <PlanSourceBadge
                    :source="plan.source"
                    :project-name="plan.source === 'project' ? plan.projectName : undefined"
                    compact
                  />
                  <span class="ui-type-meta text-muted">{{ PLAN_STATUS_LABELS[plan.status] }}</span>
                </div>
              </button>

              <!-- 右侧甘特轨道（使用 CSS 渐变网格线替代每行 288 个空 DOM 节点） -->
              <div class="gantt-track-lane relative h-14" :style="trackGridStyle">
                <div
                  v-if="barViewMap.get(plan.id)?.geometry.visible"
                  class="gantt-bar absolute top-2 bottom-2 z-[1] flex touch-pan-y items-center overflow-hidden border select-none"
                  :class="[
                    barViewMap.get(plan.id)!.classes,
                    barViewMap.get(plan.id)!.isCompact ? 'px-1' : 'px-2',
                  ]"
                  :style="{
                    left: `${barViewMap.get(plan.id)!.geometry.leftPercent}%`,
                    width: `${barViewMap.get(plan.id)!.geometry.widthPercent}%`,
                  }"
                  :title="barViewMap.get(plan.id)!.tooltip"
                  role="button"
                  tabindex="0"
                  @pointerdown="startBarDrag($event, plan, 'move')"
                  @click="handleBarClick(plan)"
                  @keydown.enter.prevent="emit('select-plan', plan)"
                  @keydown.space.prevent="emit('select-plan', plan)"
                >
                  <span
                    v-if="
                      barViewMap.get(plan.id)!.showResizeHandles &&
                      !barViewMap.get(plan.id)!.geometry.clippedStart
                    "
                    class="gantt-bar__handle absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize hover:bg-accent/50"
                    title="拖动调整开始时间"
                    @pointerdown.stop="startBarDrag($event, plan, 'resize-start')"
                    @click.stop
                  />
                  <span
                    v-if="!barViewMap.get(plan.id)!.isCompact"
                    class="ui-type-support truncate font-medium text-ink"
                  >
                    {{ plan.title }}
                  </span>
                  <span
                    v-if="
                      barViewMap.get(plan.id)!.showResizeHandles &&
                      !barViewMap.get(plan.id)!.geometry.clippedEnd
                    "
                    class="gantt-bar__handle absolute top-0 right-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-accent/50"
                    title="拖动调整结束时间"
                    @pointerdown.stop="startBarDrag($event, plan, 'resize-end')"
                    @click.stop
                  />
                </div>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
