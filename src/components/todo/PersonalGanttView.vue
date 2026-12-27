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
  startClientX: number
  trackWidthPx: number
  previewStartAt: number
  previewEndAt: number
  moved: boolean
}

interface ProjectDragWatch {
  plan: PersonalWorkspacePlan
  startClientX: number
}

interface GanttBarViewModel {
  geometry: GanttBarGeometry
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
  const { startAt: winStart, endAt: winEnd } = timeline.value

  for (const plan of allVisiblePlans.value) {
    const range =
      session && session.plan.id === plan.id
        ? { startAt: session.previewStartAt, endAt: session.previewEndAt }
        : { startAt: plan.startAt, endAt: plan.endAt }
    map.set(plan.id, {
      geometry: computeGanttBarGeometry(range, winStart, winEnd),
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

//管理拖拽改期的全局指针监听注册、移动预览、提交与取消清理
function detachDragListeners(): void {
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
    cancelDrag()
  }
}

function handlePointerMove(event: PointerEvent): void {
  if (projectDragWatch) {
    if (Math.abs(event.clientX - projectDragWatch.startClientX) >= 4) {
      const blockedPlan = projectDragWatch.plan
      cancelDrag()
      scheduleSuppressClickReset(blockedPlan.id)
      emit('project-drag-blocked', blockedPlan)
    }
    return
  }

  const session = dragSession.value
  if (!session || session.trackWidthPx <= 0) return

  const deltaPx = event.clientX - session.startClientX
  if (!session.moved && Math.abs(deltaPx) < 4) return

  const deltaMs = (deltaPx / session.trackWidthPx) * timeline.value.durationMs
  const nextRange = computeDraggedPlanRange(session.plan, deltaMs, session.kind, mode.value)

  dragSession.value = {
    ...session,
    moved: true,
    previewStartAt: nextRange.startAt,
    previewEndAt: nextRange.endAt,
  }
}

function handlePointerUp(): void {
  if (projectDragWatch) {
    cancelDrag()
    return
  }

  const session = dragSession.value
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

function handlePointerCancel(): void {
  cancelDrag()
}

function startBarDrag(
  event: PointerEvent,
  plan: PersonalWorkspacePlan,
  kind: GanttDragKind,
): void {
  if (event.button !== 0) return

  //PRD 6.5 US-ME-05：项目计划仅在确认为拖拽（位移 >= 4px）时拦截并提示，允许正常单击打开详情
  if (plan.source === 'project') {
    cancelDrag()
    projectDragWatch = { plan, startClientX: event.clientX }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerCancel)
    window.addEventListener('blur', cancelDrag)
    return
  }

  const barEl = event.currentTarget as HTMLElement | null
  const trackEl = barEl?.closest('.gantt-track-lane') as HTMLElement | null
  const trackWidthPx = trackEl?.getBoundingClientRect().width ?? 0
  if (trackWidthPx <= 0) return

  event.preventDefault()
  cancelDrag()
  dragSession.value = {
    plan,
    kind,
    startClientX: event.clientX,
    trackWidthPx,
    previewStartAt: plan.startAt,
    previewEndAt: plan.endAt,
    moved: false,
  }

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

//切换缩放或翻页时主动取消未结束拖拽
watch([mode, anchor], () => {
  cancelDrag()
})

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
      class="ui-type-meta border border-accent bg-accent/10 px-3 py-1.5 text-accent"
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
              v-for="tick in timeline.ticks"
              :key="tick.timestamp"
              class="ui-type-meta truncate border-r border-line-soft/70 px-1 py-2 text-center text-[10px] text-muted last:border-r-0"
              :class="{ 'border-r-line! font-semibold text-ink!': tick.major }"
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
                  class="gantt-bar absolute top-2 bottom-2 z-[1] flex items-center overflow-hidden border px-2 select-none"
                  :class="barViewMap.get(plan.id)!.classes"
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
                    v-if="plan.source === 'personal'"
                    class="gantt-bar__handle absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize hover:bg-accent/50"
                    title="拖动调整开始时间"
                    @pointerdown.stop="startBarDrag($event, plan, 'resize-start')"
                  />
                  <span class="ui-type-support truncate font-medium text-ink">
                    {{ plan.title }}
                  </span>
                  <span
                    v-if="plan.source === 'personal'"
                    class="gantt-bar__handle absolute top-0 right-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-accent/50"
                    title="拖动调整结束时间"
                    @pointerdown.stop="startBarDrag($event, plan, 'resize-end')"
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
