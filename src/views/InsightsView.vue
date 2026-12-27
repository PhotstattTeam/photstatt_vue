<script setup lang="ts">
//数据统计页与个人计划指标展示
//二期接入后端统计接口时保留页面结构。

import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  UiAlert,
  UiButton,
  UiCard,
  UiDescriptions,
  UiDescriptionsItem,
  UiEmpty,
  UiFlex,
  UiProgress,
  UiSpin,
  UiStatistic,
  UiTag,
  UiText,
  UiTimeline,
  UiTimelineItem,
} from 'photstatt-ui'

import AppPage from '@/components/common/AppPage.vue'
import PlanMetaTagList from '@/components/todo/PlanMetaTagList.vue'
import { useLiveClock } from '@/composables/use-live-clock'
import {
  PLANS_STORAGE_KEY_PREFIX,
  PLANS_STORAGE_VERSION,
} from '@/repositories/local-plan-repository'
import { useAuthStore } from '@/stores/auth'
import { useTodoStore } from '@/stores/todo'
import { PLAN_STATUS_TAG_TYPES, type PlanStatus } from '@/types/TodoConstant'
import {
  getPendingPlans,
  getPlanStatusInsights,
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
import { buildScopedStorageKey } from '@/utils/storage'
import { formatPlanRange } from '@/utils/time'

//定义计划四态对应的进度条与时间轴语义
type ProgressStatus = 'default' | 'success' | 'warning' | 'error'
type TimelineType = 'default' | 'info' | 'success' | 'warning' | 'error'

const PLAN_STATUS_PROGRESS_STATUS: Record<PlanStatus, ProgressStatus> = {
  not_started: 'default',
  in_progress: 'default',
  completed: 'success',
  cancelled: 'warning',
}

//初始化认证、计划状态与路由
const authStore = useAuthStore()
const todoStore = useTodoStore()
const router = useRouter()

//维护随时间推移与页面重回前台自动刷新的统计基准时间
const { now: insightsNow } = useLiveClock()

//派生当前账号名与本地存储键
const currentUserName = computed(() => authStore.displayName || authStore.currentEmail || '本地用户')

const storageKey = computed(() =>
  authStore.currentEmail.trim()
    ? buildScopedStorageKey(PLANS_STORAGE_KEY_PREFIX, authStore.currentEmail)
    : '未登录',
)
//邮箱去空格并转小写，与本地仓储分键规则保持一致

//拆分与时间无关的汇总/状态分布，模板直接绑定避免被 60 秒时钟连带重算
const summary = computed(() => todoStore.summary)
const statuses = computed(() => getPlanStatusInsights(todoStore.plans))

//随基准时间更新的时间分布、待推进与时间轴
const timeInsights = computed(() => getPlanTimeInsights(todoStore.plans, insightsNow.value))
const urgencyCounts = computed(() => countUrgentPlans(todoStore.plans, insightsNow.value))
const highestUrgency = computed<PlanUrgency>(() => {
  if (urgencyCounts.value.overdueCount > 0) return 'overdue'
  if (urgencyCounts.value.deadlineSoonCount > 0) return 'deadline_soon'
  return 'normal'
})
const urgentCardVariant = computed(() => resolveUrgencyCardVariant(highestUrgency.value))

const pendingRows = computed(() =>
  getPendingPlans(todoStore.plans, insightsNow.value).map((item) => ({
    ...item,
    deadlineSoon:
      !item.overdue && getPlanUrgency(item.plan, insightsNow.value) === 'deadline_soon',
    formattedRange: formatPlanRange(item.plan.startAt, item.plan.endAt),
  })),
)

const timelineRows = computed(() =>
  getTimelinePlans(todoStore.plans, insightsNow.value).map((item) => ({
    ...item,
    deadlineSoon:
      !item.overdue && getPlanUrgency(item.plan, insightsNow.value) === 'deadline_soon',
    timelineType: resolveTimelineType(item),
    formattedRange: formatPlanRange(item.plan.startAt, item.plan.endAt),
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

//重新加载当前账号的计划数据
function reloadPlans(): void {
  void todoStore.load().catch(() => {})
}

//挂载时加载当前邮箱名下计划：已有数据时后台静默刷新避免切页闪烁
onMounted(() => {
  if (todoStore.plans.length > 0 && !todoStore.loadError) {
    void todoStore.load({ silent: true }).catch(() => {})
    return
  }
  reloadPlans()
})
//防止直接刷新 /insights 时因内存为空误显空态
</script>

<template>
  <AppPage eyebrow="PHOTSTATT / PLAN INSIGHTS" title="数据统计" back-to="/">
    <template #description>
      当前账号：{{ currentUserName }}
      <template v-if="authStore.currentEmail && authStore.displayName">
        （{{ authStore.currentEmail }}）
      </template>
      · 与「个人计划」共享实时状态，新增、勾选或删除计划后自动同步。
    </template>

    <UiSpin :show="todoStore.loading" description="正在加载统计数据...">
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

          <section
            class="grid grid-cols-2 gap-4 max-[800px]:grid-cols-1"
            aria-label="时间分布与状态分布"
          >
            <UiCard title="时间分布" :variant="urgentCardVariant">
              <UiText level="support" tag="p" class="mt-0 mb-4 text-muted!">
                已延期仅统计未开始与进行中且已过结束时间的计划；24 小时内临近截止会以橙色提醒；今日与未来 7 天按时间段重叠统计；累计排期不含已取消计划。
              </UiText>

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
                      class="text-danger!"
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
                  <UiText level="meta" tag="span" class="text-muted!">
                    与本地今天存在重叠
                  </UiText>
                </div>

                <div
                  class="flex flex-col justify-between gap-2 rounded-ui border border-line bg-subtle p-3"
                >
                  <UiStatistic
                    label="未来 7 天"
                    :value="timeInsights.nextSevenDaysCount"
                    size="small"
                  />
                  <UiText level="meta" tag="span" class="text-muted!">
                    含今天共 7 日排期
                  </UiText>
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
                  <UiText level="meta" tag="span" class="text-muted!">
                    非已取消计划累计
                  </UiText>
                </div>
              </div>
            </UiCard>

            <UiCard title="状态分布">
              <UiText level="support" tag="p" class="mt-0 mb-4 text-muted!">
                按个人计划四态（未开始 / 进行中 / 已完成 / 已取消）统计数量与占比。
              </UiText>

              <div class="flex flex-col gap-3">
                <div
                  v-for="item in statuses"
                  :key="item.status"
                  class="insights__status-row flex flex-col gap-2"
                >
                  <div class="flex items-center justify-between gap-3">
                    <UiTag :type="PLAN_STATUS_TAG_TYPES[item.status]" size="small">
                      {{ item.label }}
                    </UiTag>
                    <UiText level="meta" tag="span" class="text-muted!">
                      {{ item.count }} 条 · {{ item.percentage }}%
                    </UiText>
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
            aria-label="进度、存储与日程明细"
          >
            <UiCard title="整体完成进度">
              <UiFlex vertical :size="12">
                <UiProgress
                  :percentage="summary.completionRate"
                  :status="completionProgressStatus"
                  label="已完成计划占比"
                />
                <UiText
                  v-if="summary.totalCount === 0"
                  tag="p"
                  level="support"
                  class="m-0 text-muted-strong!"
                >
                  当前还没有个人计划，前往「个人计划」新建第一条日程后即可在此查看进度汇总。
                </UiText>
                <UiText v-else tag="p" level="support" class="m-0 text-muted-strong!">
                  共 {{ summary.totalCount }} 条计划：已完成
                  {{ summary.completedCount }} 条、待处理
                  {{ summary.pendingCount }} 条、已取消
                  {{ summary.cancelledCount }} 条
                  <template v-if="timeInsights.overdueCount > 0">
                    ，其中 {{ timeInsights.overdueCount }} 条已延期，建议优先处理。
                  </template>
                  <template v-else>，当前推进节奏正常。</template>
                </UiText>
              </UiFlex>
            </UiCard>

            <UiCard title="当前账号与本地存储" class="insights__storage-card">
              <UiDescriptions :column="2" bordered>
                <UiDescriptionsItem
                  label="当前登录邮箱"
                  :value="authStore.currentEmail || '未登录'"
                  :span="2"
                />
                <UiDescriptionsItem label="本地存储键" :value="storageKey" :span="2" />
                <UiDescriptionsItem label="数据隔离方式" value="按登录邮箱分键隔离" />
                <UiDescriptionsItem
                  label="Schema 版本"
                  :value="`v${PLANS_STORAGE_VERSION}`"
                />
                <UiDescriptionsItem label="计划总数" :value="summary.totalCount" />
                <UiDescriptionsItem label="已延期数" :value="timeInsights.overdueCount" />
              </UiDescriptions>
            </UiCard>

            <UiCard
              title="待推进计划"
              class="col-span-full max-[800px]:col-auto"
              :variant="urgentCardVariant"
            >
              <template #header-extra>
                <UiText level="meta" tag="span" class="text-muted!">
                  按开始时间升序 · 共 {{ pendingRows.length }} 条
                </UiText>
              </template>

              <UiFlex v-if="pendingRows.length > 0" vertical :size="0">
                <div
                  v-for="item in pendingRows"
                  :key="item.plan.id"
                  class="flex flex-col gap-1 border-b border-line-soft py-3 first:pt-0 last:border-b-0 last:pb-0"
                  :class="{
                    'border-l-4 border-l-danger pl-3': item.overdue,
                    'border-l-4 border-l-warning pl-3': item.deadlineSoon,
                  }"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <UiText tag="p" level="item" class="m-0 break-words text-ink!">
                      {{ item.plan.title }}
                    </UiText>
                    <PlanMetaTagList
                      :status="item.plan.status"
                      :overdue="item.overdue"
                      :deadline-soon="item.deadlineSoon"
                      :image-count="item.plan.images?.length ?? 0"
                      :tags="item.plan.tags ?? []"
                    />
                  </div>

                  <UiText tag="p" level="meta" class="m-0 text-muted!">
                    {{ item.formattedRange }}
                  </UiText>

                  <UiText
                    v-if="item.plan.note"
                    tag="p"
                    level="support"
                    class="m-0 break-words whitespace-pre-wrap text-muted-strong!"
                  >
                    {{ item.plan.note }}
                  </UiText>
                </div>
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
                <UiText level="meta" tag="span" class="text-muted!">
                  展示 {{ timelineRows.length }} / 共 {{ summary.totalCount }} 条
                </UiText>
              </template>

              <UiTimeline v-if="timelineRows.length > 0">
                <UiTimelineItem
                  v-for="item in timelineRows"
                  :key="item.plan.id"
                  :type="item.timelineType"
                  :title="item.plan.title"
                  :time="item.formattedRange"
                >
                  <UiFlex vertical :size="6">
                    <PlanMetaTagList
                      :status="item.plan.status"
                      :overdue="item.overdue"
                      :deadline-soon="item.deadlineSoon"
                      :image-count="item.plan.images?.length ?? 0"
                      :tags="item.plan.tags ?? []"
                    />
                    <UiText
                      v-if="item.plan.note"
                      tag="p"
                      level="support"
                      class="m-0 break-words whitespace-pre-wrap text-muted-strong!"
                    >
                      {{ item.plan.note }}
                    </UiText>
                  </UiFlex>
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
