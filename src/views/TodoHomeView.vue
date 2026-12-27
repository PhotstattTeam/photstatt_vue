<script setup lang="ts">
//个人计划主页：编排列表/工作日历/甘特图三视图、计划组管理、多维筛选与抽屉交互
//二期接入后端项目计划后，直接在 workspacePlans 中合并项目分配计划即可复用全部视图与筛选逻辑

import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  UiAlert,
  UiButton,
  UiCard,
  UiCheckbox,
  UiEmpty,
  UiImagePreview,
  UiInput,
  UiProgress,
  UiRadioButton,
  UiRadioGroup,
  UiSelect,
  UiSpin,
  UiStatistic,
  UiTag,
  UiText,
  useDialog,
  useMessage,
  type ImagePreviewItem,
  type UiSelectOption,
} from 'photstatt-ui'
import { UiDatePicker } from 'photstatt-ui/date-picker'
import 'photstatt-ui/date-picker.css'

import AppPage from '@/components/common/AppPage.vue'
import StateCharacterCard from '@/components/common/StateCharacterCard.vue'
import PersonalCalendarView from '@/components/todo/PersonalCalendarView.vue'
import PersonalGanttView from '@/components/todo/PersonalGanttView.vue'
import PlanGroupHeader from '@/components/todo/PlanGroupHeader.vue'
import PlanGroupManager from '@/components/todo/PlanGroupManager.vue'
import PlanSourceBadge from '@/components/todo/PlanSourceBadge.vue'
import PlanTagBadge from '@/components/todo/PlanTagBadge.vue'
import TodoEditorDrawer, {
  type TodoEditorInitialDraft,
} from '@/components/todo/TodoEditorDrawer.vue'
import { useLiveClock } from '@/composables/use-live-clock'
import { PlanRepositoryError } from '@/repositories/plan-repository'
import { useAuthStore } from '@/stores/auth'
import { useTodoStore } from '@/stores/todo'
import {
  PLAN_SOURCES,
  PLAN_SOURCE_LABELS,
  PLAN_STATUSES,
  PLAN_STATUS_LABELS,
  PLAN_STATUS_TAG_TYPES,
  type PersonalPlan,
  type PersonalWorkspacePlan,
  type PlanImage,
  type PlanSource,
  type PlanStatus,
} from '@/types/TodoConstant'
import {
  clampPlanProgress,
  collectUniquePlanTags,
  countCompletedTasks,
  resolvePlanProgress,
  tagKey,
} from '@/utils/plan'
import {
  buildWorkspaceGroupBuckets,
  filterPlans,
  hasActivePlanFilter,
  readGroupViewPreferences,
  writeGroupViewPreferences,
  type GroupViewPreferences,
  type WorkspaceGroupBucket,
} from '@/utils/plan-filter'
import { getPlanSummary } from '@/utils/plan-insights'
import {
  getHighestPlanUrgency,
  getPlanUrgency,
  resolveUrgencyCardVariant,
  type PlanUrgency,
} from '@/utils/plan-urgency'
import { formatPlanRange } from '@/utils/time'

type WorkspaceViewMode = 'list' | 'calendar' | 'gantt'

//初始化 Store、确认弹窗与消息提示
const authStore = useAuthStore()
const todoStore = useTodoStore()
const dialog = useDialog()
const message = useMessage()

//维护随时间与页面重回前台刷新的紧急度基准时间
const { now: urgencyNow, refreshNow: refreshUrgencyNow } = useLiveClock()

//维护视图模式、抽屉、计划组管理弹窗、大图预览与单行勾选状态
const viewMode = ref<WorkspaceViewMode>('list')
const drawerVisible = ref(false)
const groupManagerVisible = ref(false)
const editingPlan = ref<PersonalWorkspacePlan | null>(null)
const initialDraft = ref<TodoEditorInitialDraft | null>(null)
const editingPlanAccountEmail = ref('')
let clearEditingPlanTimer: number | null = null
const togglingIds = ref<Set<string>>(new Set())
const deletingPlanId = ref<string | null>(null)
const previewVisible = ref(false)
const previewImages = ref<PlanImage[]>([])
const previewIndex = ref(0)

//维护当前账号的分组折叠与虚拟项目计划组排序偏好（仅存本人本地）
const groupPrefs = ref<GroupViewPreferences>(readGroupViewPreferences(authStore.currentEmail))
const collapsedGroupIds = computed(() => new Set(groupPrefs.value.collapsedIds))

//维护词条、有效日期、标签、计划组、来源与状态检索状态（切视图保持）
const searchKeyword = ref('')
const filterDate = ref<number | null>(null)
const selectedTag = ref<string | null>(null)
const selectedGroupId = ref<string | null>(null)
const selectedSource = ref<'all' | PlanSource>('all')
const selectedStatus = ref<'all' | PlanStatus>('all')

const sourceFilterOptions: UiSelectOption[] = [
  { label: '全部来源', value: 'all' },
  ...PLAN_SOURCES.map((source) => ({
    label: PLAN_SOURCE_LABELS[source],
    value: source,
  })),
]

const statusFilterOptions: UiSelectOption[] = [
  { label: '全部状态', value: 'all' },
  ...PLAN_STATUSES.map((status) => ({
    label: PLAN_STATUS_LABELS[status],
    value: status,
  })),
]

//当前个人工作区可见计划（二期接入后端后可在此合并分配给我的项目计划）
const workspacePlans = computed<PersonalWorkspacePlan[]>(() => todoStore.plans)
const workspaceSummary = computed(() => getPlanSummary(workspacePlans.value))
const validPersonalGroupIds = computed(
  () => new Set(todoStore.groups.map((group) => group.id)),
)

//汇总当前工作区全部唯一标签（预计算规范化标签键）
const availableTags = computed(() =>
  collectUniquePlanTags(workspacePlans.value).map((tag) => ({
    ...tag,
    key: tagKey(tag.label),
  })),
)

//全部未筛选的分组桶（用于构建计划组快捷筛选条）
const allGroupBuckets = computed(() =>
  buildWorkspaceGroupBuckets(workspacePlans.value, todoStore.groups, {
    includeEmptyPersonalGroups: true,
    virtualGroupOrder: groupPrefs.value.virtualGroupOrder,
  }),
)

const hasGroupBar = computed(
  () =>
    todoStore.groups.length > 0 ||
    allGroupBuckets.value.some((bucket) => bucket.kind === 'project'),
)

//标签被删光时自动清除筛选
watch(availableTags, (tags) => {
  if (!selectedTag.value) return
  const stillExists = tags.some((tag) => tag.key === selectedTag.value)
  if (!stillExists) {
    selectedTag.value = null
  }
})

//所选计划组被删除时自动回到全部
watch(allGroupBuckets, (buckets) => {
  if (!selectedGroupId.value) return
  if (!buckets.some((bucket) => bucket.id === selectedGroupId.value)) {
    selectedGroupId.value = null
  }
})
//避免计划或计划组删除后页面一直卡在无匹配结果态

//计算当前筛选状态与过滤后的计划列表
const isFiltering = computed(() =>
  hasActivePlanFilter({
    keyword: searchKeyword.value,
    date: filterDate.value,
    tag: selectedTag.value,
    groupId: selectedGroupId.value,
    source: selectedSource.value,
    status: selectedStatus.value,
  }),
)
const filteredPlans = computed(() =>
  filterPlans(
    workspacePlans.value,
    {
      keyword: searchKeyword.value,
      date: filterDate.value,
      tag: selectedTag.value,
      groupId: selectedGroupId.value,
      source: selectedSource.value,
      status: selectedStatus.value,
    },
    validPersonalGroupIds.value,
  ),
)
//筛选作用于列表、日历与甘特图三个视图，顶部汇总统计仍反映当前账号全局数据

//筛选后的分组桶（供分组列表与个人甘特图共用）
const filteredBuckets = computed<WorkspaceGroupBucket[]>(() =>
  buildWorkspaceGroupBuckets(filteredPlans.value, todoStore.groups, {
    includeEmptyPersonalGroups: false,
    virtualGroupOrder: groupPrefs.value.virtualGroupOrder,
  }),
)

const showGroupedList = computed(() => hasGroupBar.value && selectedGroupId.value === null)

//构造单行计划展示数据，避免模板重复计算紧急度、进度与分组名
interface PlanDisplayRow {
  plan: PersonalWorkspacePlan
  urgency: PlanUrgency
  formattedRange: string
  progress: number
  progressManualOverride: boolean
  taskStats: { completed: number; total: number }
  groupLabel: string | null
  tags: Array<{ id: string; label: string; color: string; key: string }>
}

function toDisplayRow(plan: PersonalWorkspacePlan): PlanDisplayRow {
  const groupLabel =
    plan.source === 'personal' && plan.groupId
      ? (todoStore.groupMap.get(plan.groupId)?.name ?? null)
      : null
  return {
    plan,
    urgency: getPlanUrgency(plan, urgencyNow.value),
    formattedRange: formatPlanRange(plan.startAt, plan.endAt),
    progress: clampPlanProgress(
      resolvePlanProgress(plan.tasks, plan.progress, plan.progressManualOverride),
      0,
    ),
    progressManualOverride: plan.progressManualOverride === true,
    taskStats: countCompletedTasks(plan.tasks),
    groupLabel,
    tags: plan.tags.map((tag) => ({
      ...tag,
      key: tagKey(tag.label),
    })),
  }
}

//统一构造列表渲染区块：分组态按计划组拆段，平铺态收敛为单个无头区块以复用同一份列表项模板
const listSections = computed<
  Array<{ id: string; bucket: WorkspaceGroupBucket | null; rows: PlanDisplayRow[] }>
>(() => {
  if (showGroupedList.value) {
    return filteredBuckets.value.map((bucket) => ({
      id: bucket.id,
      bucket,
      rows: bucket.plans.map(toDisplayRow),
    }))
  }
  return [
    {
      id: '__flat__',
      bucket: null,
      rows: filteredPlans.value.map(toDisplayRow),
    },
  ]
})

const visibleVirtualBucketIds = computed(() =>
  filteredBuckets.value
    .filter((bucket) => bucket.kind === 'project')
    .map((bucket) => bucket.id),
)

//计算列表卡片最高紧急度与变体（基于工作区全部可见计划）
const listUrgency = computed<PlanUrgency>(() =>
  getHighestPlanUrgency(workspacePlans.value, urgencyNow.value),
)
const listCardVariant = computed(() => resolveUrgencyCardVariant(listUrgency.value))
const isSearchEmpty = computed(
  () =>
    viewMode.value === 'list' &&
    !todoStore.loading &&
    workspacePlans.value.length > 0 &&
    filteredPlans.value.length === 0,
)

//派生当前账号展示名称
const currentUserName = computed(() => authStore.displayName || authStore.currentEmail || '本地用户')

function handleViewModeChange(value: string | number | boolean): void {
  if (value === 'list' || value === 'calendar' || value === 'gantt') {
    viewMode.value = value
  }
}

function handleSourceFilterChange(value: unknown): void {
  if (value === 'all' || value === 'personal' || value === 'project') {
    selectedSource.value = value
  }
}

function handleStatusFilterChange(value: unknown): void {
  if (
    value === 'all' ||
    value === 'not_started' ||
    value === 'in_progress' ||
    value === 'completed' ||
    value === 'cancelled'
  ) {
    selectedStatus.value = value
  }
}

function persistGroupPrefs(next: GroupViewPreferences): void {
  groupPrefs.value = next
  writeGroupViewPreferences(authStore.currentEmail, next)
}

function toggleGroupCollapse(groupId: string): void {
  const nextSet = new Set(groupPrefs.value.collapsedIds)
  if (nextSet.has(groupId)) {
    nextSet.delete(groupId)
  } else {
    nextSet.add(groupId)
  }
  persistGroupPrefs({
    ...groupPrefs.value,
    collapsedIds: [...nextSet],
  })
}

function moveVirtualGroup(payload: { groupId: string; direction: 'up' | 'down' }): void {
  const allVirtualIds = allGroupBuckets.value
    .filter((bucket) => bucket.kind === 'project')
    .map((bucket) => bucket.id)
  const visibleIds = visibleVirtualBucketIds.value
  const visibleIndex = visibleIds.indexOf(payload.groupId)
  if (visibleIndex < 0) return
  const targetVisibleIndex = payload.direction === 'up' ? visibleIndex - 1 : visibleIndex + 1
  if (targetVisibleIndex < 0 || targetVisibleIndex >= visibleIds.length) return

  const anchorId = visibleIds[targetVisibleIndex]!
  const nextOrder = allVirtualIds.filter((id) => id !== payload.groupId)
  const anchorIdx = nextOrder.indexOf(anchorId)
  if (anchorIdx < 0) return
  const insertIdx = payload.direction === 'up' ? anchorIdx : anchorIdx + 1
  nextOrder.splice(insertIdx, 0, payload.groupId)

  persistGroupPrefs({
    ...groupPrefs.value,
    virtualGroupOrder: nextOrder,
  })
}
//按当前可见虚拟项目组定位相邻目标再插回全量顺序，避免筛选隐藏中间组时点击上移/下移无响应

//清空全部筛选条件
function clearFilters(): void {
  searchKeyword.value = ''
  filterDate.value = null
  selectedTag.value = null
  selectedGroupId.value = null
  selectedSource.value = 'all'
  selectedStatus.value = 'all'
}

//切换当前自定义标签筛选
function toggleTagFilter(label: string): void {
  const key = tagKey(label)
  selectedTag.value = selectedTag.value === key ? null : key
}

//切换当前计划组筛选
function toggleGroupFilter(groupId: string | null): void {
  selectedGroupId.value = selectedGroupId.value === groupId ? null : groupId
}

//构造 UiImagePreview 所需预览条目列表并打开预览
const previewItems = computed<ImagePreviewItem[]>(() =>
  previewImages.value.map((image) => ({
    src: image.src,
    alt: image.name,
    title: image.name,
  })),
)

function openImagePreview(images: readonly PlanImage[], index: number): void {
  previewImages.value = [...images]
  previewIndex.value = index
  previewVisible.value = true
}

function reloadPlans(): void {
  void todoStore.load().catch(() => {})
  void todoStore.loadGroups({ silent: true }).catch(() => {})
}

function cancelPendingEditingPlanClear(): void {
  if (clearEditingPlanTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(clearEditingPlanTimer)
    clearEditingPlanTimer = null
  }
}

//大图预览关闭后立即释放图片数组引用
watch(previewVisible, (visible) => {
  if (visible) return
  previewImages.value = []
  previewIndex.value = 0
})

//抽屉关闭退场动画（300ms）结束后再清空 editingPlan 与 initialDraft，避免退场中途标题闪跳
watch(drawerVisible, (visible) => {
  cancelPendingEditingPlanClear()
  if (visible || (!editingPlan.value && !initialDraft.value)) return
  if (typeof window === 'undefined') {
    editingPlan.value = null
    initialDraft.value = null
    editingPlanAccountEmail.value = ''
    return
  }
  clearEditingPlanTimer = window.setTimeout(() => {
    clearEditingPlanTimer = null
    if (!drawerVisible.value) {
      editingPlan.value = null
      initialDraft.value = null
      editingPlanAccountEmail.value = ''
    }
  }, 320)
})

//跨标签页删除当前正编辑的个人计划时自动关闭抽屉（校验同账号避免切号清空触发误报）
watch(
  () => todoStore.plans,
  (plans) => {
    if (!drawerVisible.value || !editingPlan.value || editingPlan.value.source !== 'personal') return
    if (!authStore.currentEmail || authStore.currentEmail !== editingPlanAccountEmail.value) return
    const targetId = editingPlan.value.id
    if (plans.some((plan) => plan.id === targetId)) return
    drawerVisible.value = false
    editingPlan.value = null
    initialDraft.value = null
    editingPlanAccountEmail.value = ''
    message.warning('当前编辑的计划已在其他标签页被删除')
  },
)

//挂载时拉取当前邮箱名下计划与自建计划组
onMounted(() => {
  reloadPlans()
})

//卸载时主动清理可能残留的确认弹窗与延迟清理定时器
onBeforeUnmount(() => {
  cancelPendingEditingPlanClear()
  deletingPlanId.value = null
  dialog.destroyAll()
})

//跨标签页登出或切号时重置打开中的抽屉、弹窗、筛选态与分组偏好
watch(
  () => authStore.currentEmail,
  (nextEmail, prevEmail) => {
    if (nextEmail === prevEmail) return
    cancelPendingEditingPlanClear()
    deletingPlanId.value = null
    dialog.destroyAll()
    drawerVisible.value = false
    groupManagerVisible.value = false
    editingPlan.value = null
    initialDraft.value = null
    editingPlanAccountEmail.value = ''
    previewVisible.value = false
    previewImages.value = []
    previewIndex.value = 0
    groupPrefs.value = readGroupViewPreferences(nextEmail)
    clearFilters()
    refreshUrgencyNow()
  },
)

//控制新建与编辑抽屉开关及提示
function openCreateDrawer(draft?: TodoEditorInitialDraft): void {
  cancelPendingEditingPlanClear()
  editingPlan.value = null
  const defaultGroupId =
    selectedGroupId.value && validPersonalGroupIds.value.has(selectedGroupId.value)
      ? selectedGroupId.value
      : null
  initialDraft.value = draft ? { groupId: defaultGroupId, ...draft } : { groupId: defaultGroupId }
  editingPlanAccountEmail.value = authStore.currentEmail
  drawerVisible.value = true
}

function openEditDrawer(plan: PersonalWorkspacePlan): void {
  cancelPendingEditingPlanClear()
  editingPlan.value = plan
  initialDraft.value = null
  editingPlanAccountEmail.value = authStore.currentEmail
  drawerVisible.value = true
}

function handleDrawerSaved(_plan: PersonalPlan, mode: 'create' | 'edit'): void {
  refreshUrgencyNow()
  message.success(mode === 'create' ? '计划已创建' : '计划已更新')
}

const reschedulingIds = new Set<string>()

async function handleGanttReschedule(payload: {
  plan: PersonalWorkspacePlan
  startAt: number
  endAt: number
}): Promise<void> {
  if (payload.plan.source !== 'personal') {
    message.warning('项目计划需由项目管理员调整排期')
    return
  }
  if (reschedulingIds.has(payload.plan.id)) return
  reschedulingIds.add(payload.plan.id)
  try {
    await todoStore.update(payload.plan.id, {
      startAt: payload.startAt,
      endAt: payload.endAt,
    })
    refreshUrgencyNow()
    message.success('计划时间已更新')
  } catch (error: unknown) {
    message.error(
      error instanceof PlanRepositoryError ? error.message : '更新计划时间失败，请稍后重试',
    )
  } finally {
    reschedulingIds.delete(payload.plan.id)
  }
}

function handleProjectDragBlocked(): void {
  message.warning('项目计划需由项目管理员调整排期')
}

function handleProjectPlanUpdate(): void {
  message.info('项目计划状态与进度同步将在接入后端项目接口后生效')
}

//构造复选框无障碍读屏文案
function checkboxAriaLabel(plan: PersonalWorkspacePlan): string {
  return plan.status === 'completed' ? `取消完成：${plan.title}` : `标记完成：${plan.title}`
}

//快捷切换计划完成状态
async function handleToggleComplete(plan: PersonalWorkspacePlan, checked: boolean): Promise<void> {
  if (plan.source !== 'personal') {
    message.info('请打开项目计划详情更新状态与进度')
    return
  }
  if (togglingIds.value.has(plan.id)) return

  const next = new Set(togglingIds.value)
  next.add(plan.id)
  togglingIds.value = next

  try {
    await todoStore.toggleComplete(plan, checked)
    refreshUrgencyNow()
    message.success(checked ? '已标记为完成' : '已恢复为未开始')
  } catch (error: unknown) {
    message.error(
      error instanceof PlanRepositoryError ? error.message : '更新计划状态失败，请稍后重试',
    )
  } finally {
    const cleaned = new Set(togglingIds.value)
    cleaned.delete(plan.id)
    togglingIds.value = cleaned
  }
}
//新建 Set 赋值更新 togglingIds，保证单行禁用态准确响应

//打开二次确认弹窗并在确认后硬删除目标计划
function requestDelete(plan: PersonalWorkspacePlan): void {
  if (plan.source !== 'personal') return
  if (deletingPlanId.value !== null || togglingIds.value.has(plan.id)) return
  deletingPlanId.value = plan.id

  const releaseDeleteGuard = (): void => {
    if (deletingPlanId.value === plan.id) {
      deletingPlanId.value = null
    }
  }

  dialog.warning({
    eyebrow: 'DELETE PLAN',
    title: '删除个人计划',
    content: () =>
      h('div', { class: 'flex flex-col gap-2' }, [
        h('p', { class: 'm-0 text-on-dark' }, `确定要删除「${plan.title}」吗？`),
        h(
          'p',
          { class: 'ui-type-support m-0 text-on-dark/72' },
          '一期为硬删除，删除后该计划将从本机存储中移除且无法恢复。',
        ),
      ]),
    negativeText: '取消',
    positiveText: '确认删除',
    positiveButtonType: 'error',
    onNegativeClick: () => {
      releaseDeleteGuard()
    },
    onClose: () => {
      releaseDeleteGuard()
    },
    onAfterLeave: () => {
      releaseDeleteGuard()
    },
    onPositiveClick: async () => {
      try {
        await todoStore.remove(plan.id)
        if (editingPlan.value?.id === plan.id) {
          drawerVisible.value = false
          editingPlan.value = null
        }
        refreshUrgencyNow()
        releaseDeleteGuard()
        message.success('计划已删除')
        return true
      } catch (error: unknown) {
        message.error(
          error instanceof PlanRepositoryError ? error.message : '删除计划失败，请稍后重试',
        )
        return false
      }
    },
  })
}
//返回 false 时组件库保持弹窗打开；若删掉的是抽屉编辑项则顺手关闭抽屉防止引用已删除数据
</script>

<template>
  <AppPage eyebrow="PHOTSTATT / PERSONAL PLANS" title="我的计划">
    <template #description>
      当前账号：{{ currentUserName }}
      <template v-if="authStore.currentEmail && authStore.displayName">
        （{{ authStore.currentEmail }}）
      </template>
      · 数据按邮箱隔离保存于本机浏览器。系统管理员可查看你的个人计划。
    </template>

    <template #actions>
      <UiButton attr-type="button" secondary @click="groupManagerVisible = true">
        管理计划组
      </UiButton>
      <UiButton
        v-if="workspacePlans.length > 0 || viewMode !== 'list'"
        attr-type="button"
        type="primary"
        @click="openCreateDrawer()"
      >
        新建计划
      </UiButton>
    </template>

      <section class="grid grid-cols-3 gap-3 max-[640px]:grid-cols-1" aria-label="计划统计">
        <div class="rounded-ui border border-line bg-panel p-4">
          <UiStatistic label="全部计划" :value="workspaceSummary.totalCount" size="small" />
        </div>
        <div class="rounded-ui border border-line bg-panel p-4">
          <UiStatistic label="待处理" :value="workspaceSummary.pendingCount" size="small" />
        </div>
        <div class="rounded-ui border border-line bg-panel p-4">
          <UiStatistic label="已完成" :value="workspaceSummary.completedCount" size="small" />
        </div>
      </section>

      <UiCard title="个人计划清单" :variant="listCardVariant" :popout="isSearchEmpty">
        <template #header-extra>
          <div class="flex flex-wrap items-center gap-3">
            <UiText level="meta" tag="span" class="todo-list-meta text-muted!">
              <template v-if="isFiltering">
                筛选结果 {{ filteredPlans.length }} / 共 {{ workspaceSummary.totalCount }} 条
              </template>
              <template v-else>
                按开始时间升序 · 待处理 {{ workspaceSummary.pendingCount }} / 共
                {{ workspaceSummary.totalCount }}
              </template>
            </UiText>

            <UiRadioGroup
              class="todo-view-switcher"
              :value="viewMode"
              size="small"
              aria-label="切换个人计划视图"
              @update:value="handleViewModeChange"
            >
              <UiRadioButton value="list">列表</UiRadioButton>
              <UiRadioButton value="calendar">工作日历</UiRadioButton>
              <UiRadioButton value="gantt">甘特图</UiRadioButton>
            </UiRadioGroup>
          </div>
        </template>

        <div
          v-if="workspacePlans.length > 0"
          class="todo-toolbar mb-4 flex flex-wrap items-center gap-3 border-b border-line-soft pb-4 max-[640px]:flex-col max-[640px]:items-stretch"
          role="search"
          aria-label="计划检索与多维筛选"
        >
          <div class="min-w-0 flex-[1_1_14rem] max-[640px]:w-full max-[640px]:flex-none">
            <UiInput
              v-model="searchKeyword"
              type="search"
              clearable
              placeholder="按标题、内容描述或标签检索计划..."
              :input-props="{ 'aria-label': '按标题、内容描述或标签检索计划' }"
            />
          </div>

          <div
            class="min-w-[10.5rem] flex-[0_1_12rem] max-[640px]:w-full max-[640px]:min-w-0 max-[640px]:flex-none"
          >
            <UiDatePicker
              v-model="filterDate"
              clearable
              format="yyyy-MM-dd"
              placeholder="按有效日期筛选"
            />
          </div>

          <div class="w-[8.5rem] flex-none max-[640px]:w-full">
            <UiSelect
              :value="selectedSource"
              :options="sourceFilterOptions"
              aria-label="按来源筛选"
              @update:value="handleSourceFilterChange"
            />
          </div>

          <div class="w-[8.5rem] flex-none max-[640px]:w-full">
            <UiSelect
              :value="selectedStatus"
              :options="statusFilterOptions"
              aria-label="按状态筛选"
              @update:value="handleStatusFilterChange"
            />
          </div>

          <UiButton
            v-if="isFiltering"
            attr-type="button"
            secondary
            class="flex-none max-[640px]:w-full"
            @click="clearFilters"
          >
            清空筛选
          </UiButton>
        </div>

        <div
          v-if="hasGroupBar"
          class="todo-group-bar mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-soft pb-3"
          role="group"
          aria-label="按计划组筛选"
        >
          <UiText level="meta" tag="span" class="flex-none text-muted!">计划组</UiText>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="todo-tag-bar__all ui-type-meta relative inline-flex cursor-pointer items-center gap-1.5 rounded-ui border border-line bg-paper px-2.5 py-1 text-muted-strong transition-[background-color,border-color,color,transform] duration-120 hover:-translate-y-px hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              :class="{ 'todo-tag-bar__all--active border-accent!': selectedGroupId === null }"
              :aria-pressed="selectedGroupId === null"
              @click="selectedGroupId = null"
            >
              全部
            </button>
            <button
              v-for="bucket in allGroupBuckets"
              :key="bucket.id"
              type="button"
              class="todo-group-chip ui-type-meta inline-flex cursor-pointer items-center gap-1.5 rounded-ui border border-line bg-paper px-2.5 py-1 text-muted-strong transition-[background-color,border-color,color,transform] duration-120 hover:-translate-y-px hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              :class="{
                'todo-tag-bar__all--active border-accent!': selectedGroupId === bucket.id,
              }"
              :aria-pressed="selectedGroupId === bucket.id"
              @click="toggleGroupFilter(bucket.id)"
            >
              <span>{{ bucket.label }}</span>
              <span class="opacity-75">({{ bucket.plans.length }})</span>
            </button>
          </div>
        </div>

        <div
          v-if="workspacePlans.length > 0 && availableTags.length > 0"
          class="todo-tag-bar mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-soft pb-3"
          role="group"
          aria-label="按自定义标签筛选"
        >
          <UiText level="meta" tag="span" class="flex-none text-muted!">标签筛选</UiText>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="todo-tag-bar__all ui-type-meta relative inline-flex cursor-pointer items-center gap-1.5 rounded-ui border border-line bg-paper px-2.5 py-1 text-muted-strong transition-[background-color,border-color,color,transform] duration-120 hover:-translate-y-px hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              :class="{ 'todo-tag-bar__all--active border-accent!': selectedTag === null }"
              :aria-pressed="selectedTag === null"
              @click="selectedTag = null"
            >
              全部
            </button>
            <PlanTagBadge
              v-for="tag in availableTags"
              :key="tag.id"
              :label="tag.label"
              :color="tag.color"
              clickable
              :active="selectedTag === tag.key"
              @click="toggleTagFilter(tag.label)"
            />
          </div>
        </div>

        <UiSpin :show="todoStore.loading" description="正在加载个人计划...">
          <div v-if="!todoStore.loading && todoStore.loadError" class="flex flex-col gap-3 py-2">
            <UiAlert type="error" title="个人计划加载失败" :description="todoStore.loadError" />
            <div>
              <UiButton attr-type="button" type="primary" size="small" @click="reloadPlans">
                重新加载
              </UiButton>
            </div>
          </div>

          <!-- 工作日历视图 -->
          <PersonalCalendarView
            v-else-if="viewMode === 'calendar'"
            :plans="filteredPlans"
            :now="urgencyNow"
            @select-plan="openEditDrawer"
            @create-at="openCreateDrawer"
          />

          <!-- 个人甘特图视图 -->
          <PersonalGanttView
            v-else-if="viewMode === 'gantt'"
            :buckets="filteredBuckets"
            :collapsed-group-ids="collapsedGroupIds"
            :now="urgencyNow"
            @select-plan="openEditDrawer"
            @reschedule-plan="handleGanttReschedule"
            @project-drag-blocked="handleProjectDragBlocked"
            @toggle-group-collapse="toggleGroupCollapse"
            @move-virtual-group="moveVirtualGroup"
          />

          <!-- 列表视图空态 -->
          <UiEmpty
            v-else-if="!todoStore.loading && workspacePlans.length === 0"
            description="还没有个人计划，创建第一条待办开始安排时间吧。"
          >
            <template #extra>
              <UiButton attr-type="button" type="primary" @click="openCreateDrawer()">
                新建计划
              </UiButton>
            </template>
          </UiEmpty>

          <StateCharacterCard
            v-else-if="!todoStore.loading && filteredPlans.length === 0"
            class="todo-search-empty mt-2"
            state="not_found"
            image-alt="未找到匹配项目表情包"
          >
            <template #actions>
              <UiButton attr-type="button" secondary @click="clearFilters"> 清空筛选 </UiButton>
            </template>
          </StateCharacterCard>

          <!-- 统一列表渲染：分组态带可折叠组头，平铺态直接展示列表项 -->
          <div v-else :class="showGroupedList ? 'flex flex-col gap-5' : ''">
            <component
              :is="section.bucket ? 'section' : 'div'"
              v-for="section in listSections"
              :key="section.id"
              :class="
                section.bucket
                  ? 'todo-group-section flex flex-col gap-3 border border-line-soft bg-paper/40 p-3'
                  : ''
              "
              :aria-label="section.bucket ? `计划组：${section.bucket.label}` : undefined"
            >
              <header
                v-if="section.bucket"
                class="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft pb-2"
              >
                <PlanGroupHeader
                  :bucket="section.bucket"
                  :count="section.rows.length"
                  :collapsed="collapsedGroupIds.has(section.bucket.id)"
                  :is-virtual-first="visibleVirtualBucketIds[0] === section.bucket.id"
                  :is-virtual-last="
                    visibleVirtualBucketIds[visibleVirtualBucketIds.length - 1] ===
                    section.bucket.id
                  "
                  @toggle-collapse="toggleGroupCollapse"
                  @move-virtual="moveVirtualGroup"
                />
              </header>

              <ul
                v-if="!section.bucket || !collapsedGroupIds.has(section.bucket.id)"
                class="m-0 flex list-none flex-col p-0"
              >
                <li
                  v-for="row in section.rows"
                  :key="row.plan.id"
                  class="todo-item grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-4 border-b border-line-soft py-4 first:pt-0 last:border-b-0 last:pb-0 max-[640px]:grid-cols-[auto_minmax(0,1fr)]"
                  :class="{
                    'todo-item--overdue border-l-4 border-l-danger pl-3':
                      row.urgency === 'overdue',
                    'todo-item--deadline border-l-4 border-l-warning pl-3':
                      row.urgency === 'deadline_soon',
                  }"
                >
                  <div class="pt-1">
                    <UiCheckbox
                      :checked="row.plan.status === 'completed'"
                      :disabled="
                        row.plan.source !== 'personal' || togglingIds.has(row.plan.id)
                      "
                      :aria-label="checkboxAriaLabel(row.plan)"
                      @update:checked="(checked) => handleToggleComplete(row.plan, checked)"
                    />
                  </div>

                  <div class="flex min-w-0 flex-col gap-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <UiText
                        level="item"
                        tag="p"
                        :delete="row.plan.status === 'completed'"
                        class="todo-item__title m-0 break-words"
                        :class="{
                          'text-muted!':
                            row.plan.status === 'completed' || row.plan.status === 'cancelled',
                        }"
                      >
                        {{ row.plan.title }}
                      </UiText>
                      <PlanSourceBadge
                        :source="row.plan.source"
                        :project-name="
                          row.plan.source === 'project' ? row.plan.projectName : undefined
                        "
                        :sub-project-name="
                          row.plan.source === 'project' ? row.plan.subProjectName : undefined
                        "
                      />
                      <UiTag v-if="!section.bucket && row.groupLabel" size="small" type="default">
                        {{ row.groupLabel }}
                      </UiTag>
                      <UiTag :type="PLAN_STATUS_TAG_TYPES[row.plan.status]" size="small">
                        {{ PLAN_STATUS_LABELS[row.plan.status] }}
                      </UiTag>
                      <UiTag v-if="row.urgency === 'overdue'" type="error" size="small">
                        已逾期
                      </UiTag>
                      <UiTag
                        v-else-if="row.urgency === 'deadline_soon'"
                        type="warning"
                        size="small"
                      >
                        24h 内截止
                      </UiTag>
                    </div>

                    <UiText level="meta" tag="p" class="m-0 text-muted!">
                      {{ row.formattedRange }}
                    </UiText>

                    <div
                      v-if="row.progress > 0 || row.taskStats.total > 0"
                      class="mt-1 flex flex-wrap items-center gap-3"
                    >
                      <div class="w-36 max-w-full">
                        <UiProgress
                          :percentage="row.progress"
                          :status="row.plan.status === 'completed' ? 'success' : 'default'"
                          :show-indicator="false"
                        />
                      </div>
                      <UiText level="meta" tag="span" class="text-muted!">
                        进度 {{ row.progress }}%
                        <template v-if="row.taskStats.total > 0">
                          · 任务 {{ row.taskStats.completed }}/{{ row.taskStats.total }}
                        </template>
                        <template v-if="row.progressManualOverride"> · 手动</template>
                      </UiText>
                    </div>

                    <div
                      v-if="row.tags.length > 0"
                      class="todo-item__tags mt-1 flex flex-wrap items-center gap-2"
                      aria-label="自定义标签"
                    >
                      <PlanTagBadge
                        v-for="tag in row.tags"
                        :key="tag.id"
                        :label="tag.label"
                        :color="tag.color"
                        clickable
                        :active="selectedTag === tag.key"
                        :title="`按标签「${tag.label}」筛选`"
                        @click="toggleTagFilter(tag.label)"
                      />
                    </div>

                    <UiText
                      v-if="row.plan.note"
                      level="body"
                      tag="p"
                      class="mt-1 mb-0 break-words whitespace-pre-wrap"
                      :class="
                        row.plan.status === 'completed' || row.plan.status === 'cancelled'
                          ? 'text-muted!'
                          : 'text-muted-strong!'
                      "
                    >
                      {{ row.plan.note }}
                    </UiText>

                    <ul
                      v-if="row.plan.images.length > 0"
                      class="mt-2 mb-0 flex list-none flex-wrap gap-2 p-0"
                      aria-label="计划图片附件"
                    >
                      <li v-for="(image, imgIndex) in row.plan.images" :key="image.id">
                        <button
                          type="button"
                          class="todo-item__thumb-btn block size-15 cursor-zoom-in overflow-hidden rounded-ui border border-line-strong bg-subtle p-0 transition-[border-color,transform] duration-120 hover:-translate-y-px hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                          :aria-label="`查看大图：${image.name}`"
                          @click="openImagePreview(row.plan.images, imgIndex)"
                        >
                          <img
                            class="block size-full object-cover"
                            :src="image.src"
                            :alt="image.name"
                            loading="lazy"
                          />
                        </button>
                      </li>
                    </ul>
                  </div>

                  <div
                    class="flex flex-wrap items-center gap-2 max-[640px]:col-start-2 max-[640px]:mt-2"
                  >
                    <UiButton
                      attr-type="button"
                      size="small"
                      secondary
                      :disabled="togglingIds.has(row.plan.id) || deletingPlanId === row.plan.id"
                      @click="openEditDrawer(row.plan)"
                    >
                      {{ row.plan.source === 'project' ? '详情' : '编辑' }}
                    </UiButton>
                    <UiButton
                      v-if="row.plan.source === 'personal'"
                      attr-type="button"
                      size="small"
                      type="error"
                      tertiary
                      :disabled="togglingIds.has(row.plan.id) || deletingPlanId === row.plan.id"
                      @click="requestDelete(row.plan)"
                    >
                      删除
                    </UiButton>
                  </div>
                </li>
              </ul>
            </component>
          </div>
        </UiSpin>
      </UiCard>

      <TodoEditorDrawer
        v-model:show="drawerVisible"
        :plan="editingPlan"
        :initial-draft="initialDraft"
        @saved="handleDrawerSaved"
        @update-project-plan="handleProjectPlanUpdate"
      />

      <PlanGroupManager v-model:show="groupManagerVisible" />

      <UiImagePreview
        v-model:show="previewVisible"
        v-model:current-index="previewIndex"
        :images="previewItems"
      />
  </AppPage>
</template>

<style scoped>
/*仅保留左侧信号条与选中态主题 token（使用 --ui-action-primary-* 保证深浅主题对比度达标）*/
.todo-tag-bar__all::before {
  content: '';
  display: inline-block;
  width: 0.35rem;
  height: 0.35rem;
  background: var(--ui-color-disabled);
  transition: background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.todo-tag-bar__all:hover::before {
  background: var(--ui-color-accent);
}

.todo-tag-bar__all--active {
  background: var(--ui-action-primary-bg);
  color: var(--ui-action-primary-text) !important;
}

.todo-tag-bar__all--active::before {
  background: color-mix(in srgb, var(--ui-action-primary-text) 85%, transparent);
}
</style>
