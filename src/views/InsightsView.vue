<script setup lang="ts">
//数据统计页与个人计划指标展示
//二期接入后端统计接口时保留页面结构。

import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  UiAlert,
  UiButton,
  UiCard,
  UiEmpty,
  UiFlex,
  UiProgress,
  UiSkeleton,
  UiSpin,
  UiStatistic,
  UiTag,
  UiText,
  UiTimeline,
  UiTimelineItem,
} from 'photstatt-ui'

import AppPage from '@/components/common/AppPage.vue'
import PlanMetaTagList from '@/components/todo/PlanMetaTagList.vue'
import PlanSourceBadge from '@/components/todo/PlanSourceBadge.vue'
import { useLiveClock } from '@/composables/use-live-clock'
import { useTodoStore } from '@/stores/todo'
import type { PersonalWorkspacePlan, PlanStatus } from '@/types/TodoConstant'
import {
  formatPlanProgressSummary,
  getPendingPlans,
  getPlanGroupInsights,
  getPlanSourceInsights,
  getPlanStatusInsights,
  getPlanTaskInsights,
  getPlanTimeInsights,
  getTimelinePlans,
  type PlanInsightItem,
} from '@/utils/plan-insights'
import {
  countUrgentPlans,
  getPlanUrgency,
  resolveUrgencyCardVariant,
  type PlanUrgency,
} from '@/utils/plan-urgency'
import { formatPlanRange } from '@/utils/time'

//定义计划四态对应的进度条、圆点与时间轴语义
type ProgressStatus = 'default' | 'success' | 'warning' | 'error'
type TimelineType = 'default' | 'info' | 'success' | 'warning' | 'error'

const PLAN_STATUS_PROGRESS_STATUS: Record<PlanStatus, ProgressStatus> = {
  not_started: 'default',
  in_progress: 'default',
  completed: 'success',
  cancelled: 'warning',
}

const PLAN_STATUS_DOT_CLASSES: Record<PlanStatus, string> = {
  not_started: 'bg-muted/60',
  in_progress: 'bg-accent',
  completed: 'bg-success',
  cancelled: 'bg-muted/40',
}

//初始化计划状态与路由
const todoStore = useTodoStore()
const router = useRouter()

//维护随时间推移与页面重回前台自动刷新的统计基准时间
const { now: insightsNow } = useLiveClock()

//拆分与时间无关的汇总、状态、任务与来源分布，模板直接绑定避免被 60 秒时钟连带重算
const summary = computed(() => todoStore.summary)
const statuses = computed(() => getPlanStatusInsights(todoStore.plans))
const taskInsights = computed(() => getPlanTaskInsights(todoStore.plans))
const sourceInsights = computed(() => getPlanSourceInsights(todoStore.plans))

//随基准时间更新的时间分布、计划组分布、待推进与时间轴
const timeInsights = computed(() => getPlanTimeInsights(todoStore.plans, insightsNow.value))
const groupInsights = computed(() =>
  getPlanGroupInsights(todoStore.plans, todoStore.groups, insightsNow.value),
)
const urgencyCounts = computed(() => countUrgentPlans(todoStore.plans, insightsNow.value))
const highestUrgency = computed<PlanUrgency>(() => {
  if (urgencyCounts.value.overdueCount > 0) return 'overdue'
  if (urgencyCounts.value.deadlineSoonCount > 0) return 'deadline_soon'
  return 'normal'
})
const urgentCardVariant = computed(() => resolveUrgencyCardVariant(highestUrgency.value))

function resolveGroupLabel(plan: PersonalWorkspacePlan): string | null {
  if (plan.source === 'project') {
    const projectName = plan.projectName.trim() || '未命名项目'
    const subName = plan.subProjectName.trim()
    return subName ? `${projectName} / ${subName}` : projectName
  }
  if (!plan.groupId) return null
  return todoStore.groupMap.get(plan.groupId)?.name ?? null
}

const pendingRows = computed(() =>
  getPendingPlans(todoStore.plans, insightsNow.value).map((item) => ({
    ...item,
    deadlineSoon:
      !item.overdue && getPlanUrgency(item.plan, insightsNow.value) === 'deadline_soon',
    formattedRange: formatPlanRange(item.plan.startAt, item.plan.endAt),
    groupLabel: resolveGroupLabel(item.plan),
    progressSummary: formatPlanProgressSummary(item.plan),
  })),
)

const timelineRows = computed(() =>
  getTimelinePlans(todoStore.plans, insightsNow.value).map((item) => ({
    ...item,
    deadlineSoon:
      !item.overdue && getPlanUrgency(item.plan, insightsNow.value) === 'deadline_soon',
    timelineType: resolveTimelineType(item),
    formattedRange: formatPlanRange(item.plan.startAt, item.plan.endAt),
    groupLabel: resolveGroupLabel(item.plan),
    progressSummary: formatPlanProgressSummary(item.plan),
  })),
)

//计算整体进度条的状态语义
const completionProgressStatus = computed<ProgressStatus>(() => {
  if (summary.value.totalCount > 0 && summary.value.completionRate === 100) {
    return 'success'
  }
  if (timeInsights.value.overdueCount > 0) {
    return 'warning'
  }
  return 'default'
})
//全部完成优先标绿，存在延期时标黄提醒

//映射时间轴节点对应的状态色
function resolveTimelineType(item: PlanInsightItem): TimelineType {
  if (item.overdue) return 'error'
  switch (item.plan.status) {
    case 'completed':
      return 'success'
    case 'in_progress':
      return 'info'
    case 'cancelled':
      return 'warning'
    case 'not_started':
      return 'default'
  }
}
//已延期优先级高于普通状态，便于在时间轴中优先识别

//跳转回个人计划主页
function goToPlans(): void {
  void router.push('/')
}

//点击统计页计划条目时跳回个人计划主页并打开对应抽屉
function openPlanOnHome(planId: string): void {
  todoStore.requestOpenPlan(planId)
  void router.push('/')
}

//重新加载当前账号的计划与计划组数据
function reloadPlans(): void {
  void todoStore.load().catch(() => {})
  void todoStore.loadGroups({ silent: true }).catch(() => {})
}

//挂载时加载当前邮箱名下计划与计划组：已加载完成时后台静默刷新避免切页闪烁
onMounted(() => {
  void todoStore.loadGroups({ silent: true }).catch(() => {})
  if (todoStore.plansLoaded && !todoStore.loadError) {
    void todoStore.load({ silent: true }).catch(() => {})
    return
  }
  void todoStore.load().catch(() => {})
})
//防止直接刷新 /insights 时因内存为空误显空态或缺失计划组名称
</script>

<template>
  <AppPage eyebrow="PHOTSTATT / PLAN INSIGHTS" title="数据统计" back-to="/">
    <div
      v-if="todoStore.loading && todoStore.plans.length === 0"
      class="flex flex-col gap-4"
      aria-busy="true"
      aria-label="正在加载统计数据"
    >
      <section class="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">
        <UiCard v-for="n in 4" :key="n" size="small" variant="subtle">
          <UiSkeleton :rows="2" animated />
        </UiCard>
      </section>
      <div class="grid grid-cols-2 gap-4 max-[800px]:grid-cols-1">
        <UiCard v-for="n in 2" :key="n">
          <UiSkeleton :rows="4" animated title />
        </UiCard>
      </div>
    </div>

    <UiSpin v-else :show="todoStore.loading" description="正在加载统计数据...">
        <div v-if="!todoStore.loading && todoStore.loadError" class="flex flex-col gap-3">
          <UiAlert type="error" title="统计数据加载失败" :description="todoStore.loadError" />
          <div>
            <UiButton attr-type="button" type="primary" size="small" @click="reloadPlans">
              重新加载
            </UiButton>
          </div>
        </div>

        <div v-else class="flex flex-col gap-4">
          <section
            class="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4"
            aria-label="核心计划统计"
          >
            <UiCard size="small" variant="subtle">
              <UiStatistic label="全部计划" :value="summary.totalCount" />
            </UiCard>
            <UiCard size="small" variant="subtle">
              <UiStatistic label="待处理" :value="summary.pendingCount" />
            </UiCard>
            <UiCard size="small" variant="subtle">
              <UiStatistic label="已完成" :value="summary.completedCount" />
            </UiCard>
            <UiCard size="small" variant="subtle">
              <UiStatistic
                label="完成率"
                :value="summary.completionRate"
                suffix="%"
              />
            </UiCard>
          </section>

          <div class="flex flex-col gap-2 rounded-ui border border-line bg-panel px-4 py-3">
            <UiProgress
              :percentage="summary.completionRate"
              :status="completionProgressStatus"
              label="整体完成进度"
            />
            <UiText
              v-if="summary.totalCount > 0"
              tag="p"
              level="meta"
              class="m-0 text-muted! tabular-nums"
            >
              已完成 {{ summary.completedCount }} · 待处理 {{ summary.pendingCount }} · 已取消
              {{ summary.cancelledCount }}
              <template v-if="timeInsights.overdueCount > 0">
                · 已延期 {{ timeInsights.overdueCount }}
              </template>
            </UiText>
          </div>

          <section
            class="grid grid-cols-2 gap-4 max-[800px]:grid-cols-1"
            aria-label="时间分布与状态分布"
          >
            <UiCard title="时间分布" :variant="urgentCardVariant">
              <div class="grid grid-cols-2 gap-3 max-[520px]:grid-cols-1">
                <div
                  class="flex flex-col justify-between gap-2 rounded-ui border border-line bg-subtle p-3"
                  :class="{
                    'insights__time-tile--overdue border-danger! border-l-4!':
                      timeInsights.overdueCount > 0,
                    'insights__time-tile--deadline border-warning! border-l-4!':
                      timeInsights.overdueCount === 0 && urgencyCounts.deadlineSoonCount > 0,
                  }"
                >
                  <UiStatistic
                    label="已延期"
                    :value="timeInsights.overdueCount"
                    size="small"
                  />
                  <div class="flex flex-wrap items-center gap-2">
                    <UiTag v-if="timeInsights.overdueCount > 0" type="error" size="small">
                      需尽快处理
                    </UiTag>
                    <UiTag
                      v-else-if="urgencyCounts.deadlineSoonCount > 0"
                      type="warning"
                      size="small"
                    >
                      24h 内截止 {{ urgencyCounts.deadlineSoonCount }} 条
                    </UiTag>
                    <UiText
                      v-if="timeInsights.overdueCount > 0"
                      level="meta"
                      tag="span"
                      class="text-danger! tabular-nums"
                    >
                      共 {{ timeInsights.overdueCount }} 条超时未完成
                    </UiText>
                    <UiText v-else level="meta" tag="span" class="text-muted!">
                      当前无延期计划
                    </UiText>
                  </div>
                </div>

                <div
                  class="flex flex-col justify-between gap-2 rounded-ui border border-line bg-subtle p-3"
                >
                  <UiStatistic
                    label="今日安排"
                    :value="timeInsights.todayCount"
                    size="small"
                  />
                </div>

                <div
                  class="flex flex-col justify-between gap-2 rounded-ui border border-line bg-subtle p-3"
                >
                  <UiStatistic
                    label="未来 7 天"
                    :value="timeInsights.nextSevenDaysCount"
                    size="small"
                  />
                </div>

                <div
                  class="flex flex-col justify-between gap-2 rounded-ui border border-line bg-subtle p-3"
                >
                  <UiStatistic
                    label="累计排期时长"
                    :value="timeInsights.scheduledHours"
                    :precision="1"
                    suffix="小时"
                    size="small"
                  />
                </div>
              </div>
            </UiCard>

            <UiCard title="状态分布">
              <div class="flex flex-col gap-3">
                <div
                  v-for="item in statuses"
                  :key="item.status"
                  class="insights__status-row flex flex-col gap-2"
                >
                  <div class="flex items-center justify-between gap-3">
                    <span class="ui-type-support inline-flex items-center gap-2 text-ink!">
                      <span
                        class="size-2 rounded-full"
                        :class="PLAN_STATUS_DOT_CLASSES[item.status]"
                        aria-hidden="true"
                      />
                      <span>{{ item.label }}</span>
                    </span>
                    <div class="grid min-w-[6.75rem] grid-cols-[1fr_3rem] items-center gap-2 text-right tabular-nums">
                      <UiText level="meta" tag="span" class="text-muted!">
                        {{ item.count }} 条
                      </UiText>
                      <UiText level="meta" tag="span" class="text-muted-strong!">
                        {{ item.percentage }}%
                      </UiText>
                    </div>
                  </div>
                  <UiProgress
                    :percentage="item.percentage"
                    :status="PLAN_STATUS_PROGRESS_STATUS[item.status]"
                    :show-indicator="false"
                  />
                </div>
              </div>
            </UiCard>
          </section>

          <section
            class="grid grid-cols-2 gap-4 max-[800px]:grid-cols-1"
            aria-label="计划组、子任务与来源分布"
          >
            <UiCard title="计划组分布" class="insights__group-card">
              <template #header-extra>
                <UiText level="meta" tag="span" class="text-muted! tabular-nums">
                  共 {{ groupInsights.length }} 组
                </UiText>
              </template>

              <div v-if="groupInsights.length > 0" class="flex flex-col gap-3">
                <div
                  v-for="group in groupInsights"
                  :key="group.id"
                  class="insights__group-row flex flex-col gap-2 rounded-ui border border-line-soft bg-subtle/50 p-3"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <UiText level="item" tag="span" class="text-ink!">{{ group.label }}</UiText>
                      <span
                        v-if="group.kind === 'project'"
                        class="ui-type-meta rounded-tag border border-accent/50 bg-accent/10 px-1.5 py-0.5 text-accent!"
                      >
                        项目聚合
                      </span>
                      <UiTag v-if="group.overdueCount > 0" type="error" size="small">
                        逾期 {{ group.overdueCount }}
                      </UiTag>
                    </div>
                    <UiText level="meta" tag="span" class="text-right text-muted! tabular-nums">
                      {{ group.totalCount }} 条（{{ group.sharePercentage }}%）· 完成率
                      {{ group.completionRate }}%
                    </UiText>
                  </div>
                  <UiProgress
                    :percentage="group.completionRate"
                    :status="
                      group.totalCount > 0 && group.completionRate === 100
                        ? 'success'
                        : group.overdueCount > 0
                          ? 'warning'
                          : 'default'
                    "
                    :show-indicator="false"
                  />
                </div>
              </div>

              <UiText v-else level="support" tag="p" class="m-0 text-muted!">
                暂无计划组数据，在「个人计划」中新建后即可查看分布。
              </UiText>
            </UiCard>

            <UiCard title="子任务与来源分布" class="insights__task-source-card">
              <div class="flex flex-col gap-5">
                <div class="flex flex-col gap-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <UiText level="item" tag="span" class="text-ink!">子任务完成汇总</UiText>
                    <UiText level="meta" tag="span" class="text-muted! tabular-nums">
                      平均计划进度 {{ taskInsights.averagePlanProgress }}%
                      <template v-if="taskInsights.manualOverrideCount > 0">
                        · 手动覆盖 {{ taskInsights.manualOverrideCount }} 条
                      </template>
                    </UiText>
                  </div>

                  <div class="grid grid-cols-4 gap-2 max-[520px]:grid-cols-2">
                    <div class="rounded-ui border border-line-soft bg-subtle p-2.5">
                      <UiStatistic label="任务总数" :value="taskInsights.totalTasks" size="small" />
                    </div>
                    <div class="rounded-ui border border-line-soft bg-subtle p-2.5">
                      <UiStatistic label="已完成任务" :value="taskInsights.completedTasks" size="small" />
                    </div>
                    <div class="rounded-ui border border-line-soft bg-subtle p-2.5">
                      <UiStatistic label="进行中任务" :value="taskInsights.inProgressTasks" size="small" />
                    </div>
                    <div class="rounded-ui border border-line-soft bg-subtle p-2.5">
                      <UiStatistic label="待办任务" :value="taskInsights.todoTasks" size="small" />
                    </div>
                  </div>

                  <UiProgress
                    :percentage="taskInsights.taskCompletionRate"
                    :status="
                      taskInsights.totalTasks > 0 && taskInsights.taskCompletionRate === 100
                        ? 'success'
                        : 'default'
                    "
                    label="子任务整体完成率"
                  />
                </div>

                <div class="flex flex-col gap-3 border-t border-line-soft pt-4">
                  <UiText level="item" tag="span" class="text-ink!">计划来源分布</UiText>
                  <div
                    v-for="item in sourceInsights"
                    :key="item.source"
                    class="insights__source-row flex flex-col gap-2"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <PlanSourceBadge :source="item.source" />
                      <UiText level="meta" tag="span" class="text-right text-muted! tabular-nums">
                        {{ item.count }} 条（{{ item.percentage }}%）· 完成率
                        {{ item.completionRate }}%
                      </UiText>
                    </div>
                    <UiProgress
                      :percentage="item.percentage"
                      :status="item.source === 'project' ? 'default' : 'success'"
                      :show-indicator="false"
                    />
                  </div>
                </div>
              </div>
            </UiCard>
          </section>

          <section
            class="grid grid-cols-2 gap-4 max-[800px]:grid-cols-1"
            aria-label="待推进与日程明细"
          >
            <UiCard
              title="待推进计划"
              class="col-span-full max-[800px]:col-auto"
              :variant="urgentCardVariant"
            >
              <template #header-extra>
                <UiText level="meta" tag="span" class="text-muted! tabular-nums">
                  按开始时间升序 · 共 {{ pendingRows.length }} 条
                </UiText>
              </template>

              <UiFlex v-if="pendingRows.length > 0" vertical :size="10">
                <button
                  v-for="item in pendingRows"
                  :key="item.plan.id"
                  type="button"
                  class="insights__pending-row flex w-full cursor-pointer flex-col gap-1 rounded-ui border border-line-soft border-l-4 bg-paper/60 px-4 py-3 text-left transition-[background-color,border-color] duration-120 hover:border-accent/60 hover:bg-hover/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
                  :class="
                    item.overdue
                      ? 'border-l-danger!'
                      : item.deadlineSoon
                        ? 'border-l-warning!'
                        : 'border-l-accent/60!'
                  "
                  @click="openPlanOnHome(item.plan.id)"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <UiText tag="span" level="item" class="m-0 break-words text-ink!">
                        {{ item.plan.title }}
                      </UiText>
                      <span v-if="item.groupLabel" class="ui-type-meta text-muted!">
                        {{ item.groupLabel }}
                      </span>
                    </div>
                    <PlanMetaTagList
                      :status="item.plan.status"
                      :overdue="item.overdue"
                      :deadline-soon="item.deadlineSoon"
                      :image-count="item.plan.images?.length ?? 0"
                      :tags="item.plan.tags ?? []"
                    />
                  </div>

                  <UiText tag="span" level="meta" class="m-0 text-muted! tabular-nums">
                    {{ item.formattedRange }}
                    <template v-if="item.progressSummary"> · {{ item.progressSummary }}</template>
                  </UiText>

                  <UiText
                    v-if="item.plan.note"
                    tag="span"
                    level="support"
                    class="m-0 break-words whitespace-pre-wrap text-muted-strong!"
                  >
                    {{ item.plan.note }}
                  </UiText>
                </button>
              </UiFlex>

              <UiEmpty
                v-else
                :description="
                  summary.totalCount === 0
                    ? '当前还没有个人计划，前往创建第一条日程吧。'
                    : '所有进行中的计划均已处理完毕，可以前往新建下一阶段安排。'
                "
              >
                <template #extra>
                  <UiButton attr-type="button" type="primary" @click="goToPlans">
                    前往新建计划
                  </UiButton>
                </template>
              </UiEmpty>
            </UiCard>

            <UiCard title="近期日程时间轴" class="col-span-full max-[800px]:col-auto">
              <template #header-extra>
                <UiText level="meta" tag="span" class="text-muted! tabular-nums">
                  展示 {{ timelineRows.length }} / 共 {{ summary.totalCount }} 条
                </UiText>
              </template>

              <UiTimeline v-if="timelineRows.length > 0">
                <UiTimelineItem
                  v-for="item in timelineRows"
                  :key="item.plan.id"
                  :type="item.timelineType"
                  :time="item.formattedRange"
                >
                  <template #title>
                    <button
                      type="button"
                      class="insights__timeline-title cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-ink transition-colors duration-120 hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                      @click="openPlanOnHome(item.plan.id)"
                    >
                      {{ item.plan.title }}
                    </button>
                  </template>
                  <button
                    type="button"
                    class="insights__timeline-row flex w-full cursor-pointer flex-col gap-1.5 rounded-ui border-0 bg-transparent p-1.5 -m-1.5 text-left transition-colors duration-120 hover:bg-hover/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    @click="openPlanOnHome(item.plan.id)"
                  >
                    <div class="flex flex-wrap items-center gap-2">
                      <span v-if="item.groupLabel" class="ui-type-meta text-muted!">
                        {{ item.groupLabel }}
                      </span>
                      <PlanMetaTagList
                        :status="item.plan.status"
                        :overdue="item.overdue"
                        :deadline-soon="item.deadlineSoon"
                        :image-count="item.plan.images?.length ?? 0"
                        :tags="item.plan.tags ?? []"
                      />
                    </div>
                    <UiText
                      v-if="item.progressSummary"
                      tag="span"
                      level="meta"
                      class="m-0 text-muted! tabular-nums"
                    >
                      {{ item.progressSummary }}
                    </UiText>
                    <UiText
                      v-if="item.plan.note"
                      tag="span"
                      level="support"
                      class="m-0 break-words whitespace-pre-wrap text-muted-strong!"
                    >
                      {{ item.plan.note }}
                    </UiText>
                  </button>
                </UiTimelineItem>
              </UiTimeline>

              <UiEmpty
                v-else
                description="暂无个人日程记录，创建计划后将在此按时间顺序呈现。"
              >
                <template #extra>
                  <UiButton attr-type="button" secondary @click="goToPlans">
                    返回个人计划
                  </UiButton>
                </template>
              </UiEmpty>
            </UiCard>
          </section>
        </div>
      </UiSpin>
  </AppPage>
</template>

<style scoped>
/*仅保留组件库内部穿透样式与 color-mix() 告警底色*/
.insights__time-tile--overdue {
  background: color-mix(in srgb, var(--ui-color-danger) 8%, var(--ui-surface-subtle));
}

.insights__time-tile--deadline {
  background: color-mix(in srgb, var(--ui-color-warning) 8%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .insights__time-tile--overdue {
  background: color-mix(in srgb, var(--ui-color-danger) 14%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .insights__time-tile--deadline {
  background: color-mix(in srgb, var(--ui-color-warning) 14%, var(--ui-surface-subtle));
}

.insights__status-row :deep(.ui-progress) {
  padding: 0;
  border: 0;
  background: transparent;
}

.insights__storage-card :deep(.ui-descriptions-item__value) {
  overflow-wrap: anywhere;
}
</style>
