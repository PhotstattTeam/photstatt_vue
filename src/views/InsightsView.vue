<script setup lang="ts">
//数据统计页与个人计划指标展示
//二期接入后端统计接口时保留页面结构。

import { computed, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  UiButton,
  UiCard,
  UiDescriptions,
  UiDescriptionsItem,
  UiEmpty,
  UiFlex,
  UiPage,
  UiProgress,
  UiSpin,
  UiStatistic,
  UiTag,
  UiText,
  UiTimeline,
  UiTimelineItem,
  UiTitle,
} from 'photstatt-ui'

import PlanTagBadge from '@/components/todo/PlanTagBadge.vue'
import {
  PLANS_STORAGE_KEY_PREFIX,
  PLANS_STORAGE_VERSION,
} from '@/repositories/local-plan-repository'
import { useAuthStore } from '@/stores/auth'
import { useTodoStore } from '@/stores/todo'
import { PLAN_STATUS_LABELS, type PlanStatus } from '@/types/TodoConstant'
import { getPlanInsights, type PlanInsightItem } from '@/utils/plan-insights'
import {
  countUrgentPlans,
  getHighestPlanUrgency,
  getPlanUrgency,
  resolveUrgencyCardVariant,
} from '@/utils/plan-urgency'
import { formatPlanRange } from '@/utils/time'

//定义计划四态对应的展示语义
type StatusTagType = 'default' | 'info' | 'success' | 'warning'
type ProgressStatus = 'default' | 'success' | 'warning' | 'error'
type TimelineType = 'default' | 'info' | 'success' | 'warning' | 'error'

const PLAN_STATUS_TAG_TYPES: Record<PlanStatus, StatusTagType> = {
  not_started: 'default',
  in_progress: 'info',
  completed: 'success',
  cancelled: 'warning',
}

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

//锁定本次访问的统计基准时间
const insightsNow = Date.now()
//进入页面时固定当前时间，避免同次渲染内延期数漂移

//派生当前账号名与本地存储键
const currentUserName = computed(() => authStore.displayName || authStore.currentEmail || '本地用户')

const storageKey = computed(() => {
  const normalizedEmail = authStore.currentEmail.trim().toLowerCase()
  return normalizedEmail ? `${PLANS_STORAGE_KEY_PREFIX}${normalizedEmail}` : '未登录'
})
//邮箱去空格并转小写，与本地仓储分键规则保持一致

//汇总统计指标与卡片紧急度变体
const insights = computed(() => getPlanInsights(todoStore.plans, insightsNow))
const urgencyCounts = computed(() => countUrgentPlans(todoStore.plans, insightsNow))
const highestUrgency = computed(() => getHighestPlanUrgency(todoStore.plans, insightsNow))
const urgentCardVariant = computed(() => resolveUrgencyCardVariant(highestUrgency.value))

//判断待推进项是否处于临近截止态
function isDeadlineSoonItem(item: PlanInsightItem): boolean {
  return !item.overdue && getPlanUrgency(item.plan, insightsNow) === 'deadline_soon'
}

//计算整体进度条的状态语义
const completionProgressStatus = computed<ProgressStatus>(() => {
  if (insights.value.summary.totalCount > 0 && insights.value.summary.completionRate === 100) {
    return 'success'
  }
  if (insights.value.time.overdueCount > 0) {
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

//挂载时加载当前邮箱名下计划
onMounted(() => {
  void todoStore.load()
})
//防止直接刷新 /insights 时因内存为空误显空态
</script>

<template>
  <UiPage class="insights-page-root">
    <div class="insights-page">
      <header class="insights-header">
        <div class="insights-header__intro">
          <UiText level="meta" tag="p" class="insights-eyebrow">PHOTSTATT / PLAN INSIGHTS</UiText>
          <UiTitle level="display" tag="h1" class="insights-title">数据统计</UiTitle>
          <UiText level="support" tag="p" class="insights-subtitle">
            当前账号：{{ currentUserName }}
            <template v-if="authStore.currentEmail && authStore.displayName">
              （{{ authStore.currentEmail }}）
            </template>
            · 与「个人计划」共享实时状态，新增、勾选或删除计划后自动同步。
          </UiText>
        </div>

        <div class="insights-header__actions">
          <RouterLink class="insights-back ui-type-meta" to="/">← 返回个人计划</RouterLink>
        </div>
      </header>

      <UiSpin :show="todoStore.loading" description="正在加载统计数据...">
        <div class="insights-content">
          <section class="insights__stats" aria-label="核心计划统计">
            <UiCard size="small" variant="subtle">
              <UiStatistic label="全部计划" :value="insights.summary.totalCount" />
            </UiCard>
            <UiCard size="small" variant="subtle">
              <UiStatistic label="待处理" :value="insights.summary.pendingCount" />
            </UiCard>
            <UiCard size="small" variant="subtle">
              <UiStatistic label="已完成" :value="insights.summary.completedCount" />
            </UiCard>
            <UiCard size="small" variant="subtle">
              <UiStatistic
                label="完成率"
                :value="insights.summary.completionRate"
                suffix="%"
              />
            </UiCard>
          </section>

          <section class="insights__metadata" aria-label="时间分布与状态分布">
            <UiCard title="时间分布" :variant="urgentCardVariant">
              <UiText level="support" tag="p" class="insights__card-hint">
                已延期仅统计未开始与进行中且已过结束时间的计划；24 小时内临近截止会以橙色提醒；今日与未来 7 天按时间段重叠统计；累计排期不含已取消计划。
              </UiText>

              <div class="insights__time-grid">
                <div
                  class="insights__time-tile"
                  :class="{
                    'insights__time-tile--overdue': insights.time.overdueCount > 0,
                    'insights__time-tile--deadline':
                      insights.time.overdueCount === 0 && urgencyCounts.deadlineSoonCount > 0,
                  }"
                >
                  <UiStatistic
                    label="已延期"
                    :value="insights.time.overdueCount"
                    size="small"
                  />
                  <div class="insights__tile-footer">
                    <UiTag v-if="insights.time.overdueCount > 0" type="error" size="small">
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
                      v-if="insights.time.overdueCount > 0"
                      level="meta"
                      tag="span"
                      class="insights__overdue-text"
                    >
                      共 {{ insights.time.overdueCount }} 条超时未完成
                    </UiText>
                    <UiText v-else level="meta" tag="span" class="insights__tile-note">
                      当前无延期计划
                    </UiText>
                  </div>
                </div>

                <div class="insights__time-tile">
                  <UiStatistic
                    label="今日安排"
                    :value="insights.time.todayCount"
                    size="small"
                  />
                  <UiText level="meta" tag="span" class="insights__tile-note">
                    与本地今天存在重叠
                  </UiText>
                </div>

                <div class="insights__time-tile">
                  <UiStatistic
                    label="未来 7 天"
                    :value="insights.time.nextSevenDaysCount"
                    size="small"
                  />
                  <UiText level="meta" tag="span" class="insights__tile-note">
                    含今天共 7 日排期
                  </UiText>
                </div>

                <div class="insights__time-tile">
                  <UiStatistic
                    label="累计排期时长"
                    :value="insights.time.scheduledHours"
                    :precision="1"
                    suffix="小时"
                    size="small"
                  />
                  <UiText level="meta" tag="span" class="insights__tile-note">
                    非已取消计划累计
                  </UiText>
                </div>
              </div>
            </UiCard>

            <UiCard title="状态分布">
              <UiText level="support" tag="p" class="insights__card-hint">
                按个人计划四态（未开始 / 进行中 / 已完成 / 已取消）统计数量与占比。
              </UiText>

              <div class="insights__status-list">
                <div
                  v-for="item in insights.statuses"
                  :key="item.status"
                  class="insights__status-row"
                >
                  <div class="insights__status-head">
                    <UiTag :type="PLAN_STATUS_TAG_TYPES[item.status]" size="small">
                      {{ item.label }}
                    </UiTag>
                    <UiText level="meta" tag="span" class="insights__status-count">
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

          <section class="insights__grid" aria-label="进度、存储与日程明细">
            <UiCard title="整体完成进度">
              <UiFlex vertical :size="12">
                <UiProgress
                  :percentage="insights.summary.completionRate"
                  :status="completionProgressStatus"
                  label="已完成计划占比"
                />
                <UiText
                  v-if="insights.summary.totalCount === 0"
                  tag="p"
                  level="support"
                  class="insights__summary-copy"
                >
                  当前还没有个人计划，前往「个人计划」新建第一条日程后即可在此查看进度汇总。
                </UiText>
                <UiText v-else tag="p" level="support" class="insights__summary-copy">
                  共 {{ insights.summary.totalCount }} 条计划：已完成
                  {{ insights.summary.completedCount }} 条、待处理
                  {{ insights.summary.pendingCount }} 条、已取消
                  {{ insights.summary.cancelledCount }} 条
                  <template v-if="insights.time.overdueCount > 0">
                    ，其中 {{ insights.time.overdueCount }} 条已延期，建议优先处理。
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
                <UiDescriptionsItem label="计划总数" :value="insights.summary.totalCount" />
                <UiDescriptionsItem label="已延期数" :value="insights.time.overdueCount" />
              </UiDescriptions>
            </UiCard>

            <UiCard title="待推进计划" class="insights__wide" :variant="urgentCardVariant">
              <template #header-extra>
                <UiText level="meta" tag="span" class="insights__card-meta">
                  按开始时间升序 · 共 {{ insights.pendingPlans.length }} 条
                </UiText>
              </template>

              <UiFlex v-if="insights.pendingPlans.length > 0" vertical :size="0">
                <div
                  v-for="item in insights.pendingPlans"
                  :key="item.plan.id"
                  class="insights__plan-row"
                  :class="{
                    'insights__plan-row--overdue': item.overdue,
                    'insights__plan-row--deadline': isDeadlineSoonItem(item),
                  }"
                >
                  <div class="insights__plan-head">
                    <UiText tag="p" level="item" class="insights__plan-title">
                      {{ item.plan.title }}
                    </UiText>
                    <UiFlex :size="8" align="center" wrap>
                      <UiTag :type="PLAN_STATUS_TAG_TYPES[item.plan.status]" size="small">
                        {{ PLAN_STATUS_LABELS[item.plan.status] }}
                      </UiTag>
                      <UiTag v-if="item.overdue" type="error" size="small">已延期</UiTag>
                      <UiTag v-else-if="isDeadlineSoonItem(item)" type="warning" size="small">
                        24h 内截止
                      </UiTag>
                      <UiTag v-if="(item.plan.images?.length ?? 0) > 0" type="default" size="small">
                        附图 {{ item.plan.images.length }}
                      </UiTag>
                      <PlanTagBadge
                        v-for="tag in item.plan.tags ?? []"
                        :key="tag.id"
                        :label="tag.label"
                        :color="tag.color"
                      />
                    </UiFlex>
                  </div>

                  <UiText tag="p" level="meta" class="insights__plan-time">
                    {{ formatPlanRange(item.plan.startAt, item.plan.endAt) }}
                  </UiText>

                  <UiText
                    v-if="item.plan.note"
                    tag="p"
                    level="support"
                    class="insights__plan-note"
                  >
                    {{ item.plan.note }}
                  </UiText>
                </div>
              </UiFlex>

              <UiEmpty
                v-else
                :description="
                  insights.summary.totalCount === 0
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

            <UiCard title="近期日程时间轴" class="insights__wide">
              <template #header-extra>
                <UiText level="meta" tag="span" class="insights__card-meta">
                  展示 {{ insights.timelinePlans.length }} / 共 {{ insights.summary.totalCount }} 条
                </UiText>
              </template>

              <UiTimeline v-if="insights.timelinePlans.length > 0">
                <UiTimelineItem
                  v-for="item in insights.timelinePlans"
                  :key="item.plan.id"
                  :type="resolveTimelineType(item)"
                  :title="item.plan.title"
                  :time="formatPlanRange(item.plan.startAt, item.plan.endAt)"
                >
                  <UiFlex vertical :size="6">
                    <UiFlex :size="8" align="center" wrap>
                      <UiTag :type="PLAN_STATUS_TAG_TYPES[item.plan.status]" size="small">
                        {{ PLAN_STATUS_LABELS[item.plan.status] }}
                      </UiTag>
                      <UiTag v-if="item.overdue" type="error" size="small">已延期</UiTag>
                      <UiTag v-if="(item.plan.images?.length ?? 0) > 0" type="default" size="small">
                        附图 {{ item.plan.images.length }}
                      </UiTag>
                      <PlanTagBadge
                        v-for="tag in item.plan.tags ?? []"
                        :key="tag.id"
                        :label="tag.label"
                        :color="tag.color"
                      />
                    </UiFlex>
                    <UiText
                      v-if="item.plan.note"
                      tag="p"
                      level="support"
                      class="insights__timeline-note"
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
    </div>
  </UiPage>
</template>

<style scoped>
.insights-page-root {
  max-width: none;
  margin: 0;
  padding: 0;
}

.insights-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-6);
  width: min(64rem, 100%);
  margin: 0 auto;
  padding: var(--ui-space-6) var(--ui-space-5) var(--ui-space-8);
}

.insights-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--ui-space-4);
}

.insights-header__intro {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  min-width: 0;
}

.insights-eyebrow {
  margin: 0;
  color: var(--ui-color-accent);
}

.insights-title {
  margin: 0;
}

.insights-subtitle {
  margin: 0;
  color: var(--ui-color-muted);
}

.insights-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-3);
}

.insights-back {
  display: inline-flex;
  align-items: center;
  padding: var(--ui-space-2) var(--ui-space-3);
  color: var(--ui-color-accent);
  text-decoration: none;
  border: var(--ui-border-width) solid var(--ui-color-line);
  background: var(--ui-surface-subtle);
  transition:
    border-color var(--ui-motion-base) var(--ui-ease-standard),
    background-color var(--ui-motion-base) var(--ui-ease-standard);
}

.insights-back:hover,
.insights-back:focus-visible {
  border-color: var(--ui-color-accent);
  background: var(--ui-surface-hover);
  text-decoration: underline;
}

.insights-back:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.insights-content {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-4);
}

.insights__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--ui-space-4);
}

.insights__metadata {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-space-4);
}

.insights__card-hint {
  margin: 0 0 var(--ui-space-4);
  color: var(--ui-color-muted);
}

.insights__card-meta {
  color: var(--ui-color-muted);
}

.insights__time-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-space-3);
}

.insights__time-tile {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--ui-space-2);
  padding: var(--ui-space-3);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  background: var(--ui-surface-subtle);
}

.insights__time-tile--overdue {
  border-color: var(--ui-color-danger);
  border-left-width: var(--ui-border-width-strong);
  background: color-mix(in srgb, var(--ui-color-danger) 8%, var(--ui-surface-subtle));
}

.insights__time-tile--deadline {
  border-color: var(--ui-color-warning);
  border-left-width: var(--ui-border-width-strong);
  background: color-mix(in srgb, var(--ui-color-warning) 8%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .insights__time-tile--overdue {
  background: color-mix(in srgb, var(--ui-color-danger) 14%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .insights__time-tile--deadline {
  background: color-mix(in srgb, var(--ui-color-warning) 14%, var(--ui-surface-subtle));
}

.insights__tile-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
}

.insights__tile-note {
  color: var(--ui-color-muted);
}

.insights__overdue-text {
  color: var(--ui-color-danger);
}

.insights__status-list {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-3);
}

.insights__status-row {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
}

.insights__status-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-3);
}

.insights__status-count {
  color: var(--ui-color-muted);
}

.insights__status-row :deep(.ui-progress) {
  padding: 0;
  border: 0;
  background: transparent;
}

.insights__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-space-4);
}

.insights__wide {
  grid-column: 1 / -1;
}

.insights__summary-copy {
  margin: 0;
  color: var(--ui-color-muted-strong);
}

.insights__storage-card :deep(.ui-descriptions-item__value) {
  overflow-wrap: anywhere;
}

.insights__plan-row {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  padding: var(--ui-space-3) 0;
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.insights__plan-row:first-child {
  padding-top: 0;
}

.insights__plan-row:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.insights__plan-row--overdue {
  padding-left: var(--ui-space-3);
  border-left: var(--ui-border-width-strong) solid var(--ui-color-danger);
}

.insights__plan-row--deadline {
  padding-left: var(--ui-space-3);
  border-left: var(--ui-border-width-strong) solid var(--ui-color-warning);
}

.insights__plan-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-2);
}

.insights__plan-title {
  margin: 0;
  color: var(--ui-color-text-on-light);
  word-break: break-word;
}

.insights__plan-time {
  margin: 0;
  color: var(--ui-color-muted);
}

.insights__plan-note,
.insights__timeline-note {
  margin: 0;
  color: var(--ui-color-muted-strong);
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 800px) {
  .insights__metadata,
  .insights__grid {
    grid-template-columns: 1fr;
  }

  .insights__wide {
    grid-column: auto;
  }
}

@media (max-width: 640px) {
  .insights-page {
    padding: var(--ui-space-5) var(--ui-space-4) var(--ui-space-7);
  }
}

@media (max-width: 520px) {
  .insights__time-grid {
    grid-template-columns: 1fr;
  }
}
</style>
