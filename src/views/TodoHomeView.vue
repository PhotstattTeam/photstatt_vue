<script setup lang="ts">
//个人 Todo 首页与列表操作编排
//二期保留页面结构，按需扩展计划组与日历入口

import { computed, onMounted, ref, watch } from 'vue'
import {
  UiButton,
  UiCard,
  UiCheckbox,
  UiEmpty,
  UiInput,
  UiModal,
  UiPage,
  UiSpin,
  UiTag,
  UiText,
  UiTitle,
  useMessage,
} from 'photstatt-ui'
import { UiDatePicker } from 'photstatt-ui/date-picker'

import StateCharacterCard from '@/components/common/StateCharacterCard.vue'
import PlanTagBadge from '@/components/todo/PlanTagBadge.vue'
import TodoEditorDrawer from '@/components/todo/TodoEditorDrawer.vue'
import { PlanRepositoryError } from '@/repositories/plan-repository'
import { useAuthStore } from '@/stores/auth'
import { useTodoStore } from '@/stores/todo'
import {
  PLAN_STATUS_LABELS,
  type PersonalPlan,
  type PlanImage,
  type PlanStatus,
} from '@/types/TodoConstant'
import { collectUniquePlanTags } from '@/utils/plan'
import { filterPlans, hasActivePlanFilter } from '@/utils/plan-filter'
import {
  getHighestPlanUrgency,
  getPlanUrgency,
  resolveUrgencyCardVariant,
  type PlanUrgency,
} from '@/utils/plan-urgency'
import { formatPlanRange } from '@/utils/time'

//定义四态对应的标签语义配色
type StatusTagType = 'default' | 'info' | 'success' | 'warning'

const PLAN_STATUS_TAG_TYPES: Record<PlanStatus, StatusTagType> = {
  not_started: 'default',
  in_progress: 'info',
  completed: 'success',
  cancelled: 'warning',
}

//初始化 Store 与消息提示
const authStore = useAuthStore()
const todoStore = useTodoStore()
const message = useMessage()

//记录本次页面访问的紧急度基准时间
const urgencyNow = ref(Date.now())
//挂载与保存后刷新基准时间，避免同次渲染内状态闪烁

//维护抽屉、删除弹窗、图片预览与单行勾选状态
const drawerVisible = ref(false)
const editingPlan = ref<PersonalPlan | null>(null)
const deleteTarget = ref<PersonalPlan | null>(null)
const deleting = ref(false)
const togglingIds = ref<Set<string>>(new Set())
const previewVisible = ref(false)
const previewImages = ref<PlanImage[]>([])
const previewIndex = ref(0)
//用 deleteTarget 是否为空直接控制弹窗开关，避免目标与显隐状态不同步

//维护词条、有效日期与自定义标签检索状态
const searchKeyword = ref('')
const filterDate = ref<number | null>(null)
const selectedTag = ref<string | null>(null)

//汇总当前账号全部唯一标签
const availableTags = computed(() => collectUniquePlanTags(todoStore.plans))

//标签被删光时自动清除筛选
watch(availableTags, (tags) => {
  if (!selectedTag.value) return
  const normalized = selectedTag.value.trim().toLowerCase()
  const stillExists = tags.some((tag) => tag.label.trim().toLowerCase() === normalized)
  if (!stillExists) {
    selectedTag.value = null
  }
})
//避免计划修改或删除后页面一直卡在无匹配结果态

//计算当前筛选状态与过滤后的计划列表
const isFiltering = computed(() =>
  hasActivePlanFilter({
    keyword: searchKeyword.value,
    date: filterDate.value,
    tag: selectedTag.value,
  }),
)
const filteredPlans = computed(() =>
  filterPlans(todoStore.plans, {
    keyword: searchKeyword.value,
    date: filterDate.value,
    tag: selectedTag.value,
  }),
)
//筛选仅作用于列表展示，顶部汇总统计仍反映当前账号全局数据

//计算列表卡片最高紧急度与变体
const listUrgency = computed<PlanUrgency>(() =>
  getHighestPlanUrgency(todoStore.plans, urgencyNow.value),
)
const listCardVariant = computed(() => resolveUrgencyCardVariant(listUrgency.value))
const isSearchEmpty = computed(
  () => !todoStore.loading && todoStore.plans.length > 0 && filteredPlans.value.length === 0,
)

//计算单条计划的紧急度级别
function getRowUrgency(plan: PersonalPlan): PlanUrgency {
  return getPlanUrgency(plan, urgencyNow.value)
}

//派生当前账号展示名称
const currentUserName = computed(() => authStore.displayName || authStore.currentEmail || '本地用户')

//清空词条、日期与标签筛选
function clearFilters(): void {
  searchKeyword.value = ''
  filterDate.value = null
  selectedTag.value = null
}

//切换当前自定义标签筛选
function toggleTagFilter(label: string): void {
  const normalized = label.trim().toLowerCase()
  if (selectedTag.value?.trim().toLowerCase() === normalized) {
    selectedTag.value = null
  } else {
    selectedTag.value = label
  }
}

//打开并控制列表图片大图预览弹窗
const currentPreviewImage = computed<PlanImage | null>(() => {
  if (!previewVisible.value || previewImages.value.length === 0) return null
  const safeIdx = Math.min(Math.max(previewIndex.value, 0), previewImages.value.length - 1)
  return previewImages.value[safeIdx] ?? null
})

function openImagePreview(images: readonly PlanImage[], index: number): void {
  previewImages.value = [...images]
  previewIndex.value = index
  previewVisible.value = true
}

function stepPreviewImage(delta: number): void {
  const total = previewImages.value.length
  if (total <= 1) return
  previewIndex.value = (previewIndex.value + delta + total) % total
}

//挂载时拉取当前邮箱名下计划
onMounted(() => {
  urgencyNow.value = Date.now()
  void todoStore.load()
})

//控制新建与编辑抽屉开关及提示
function openCreateDrawer(): void {
  editingPlan.value = null
  drawerVisible.value = true
}

function openEditDrawer(plan: PersonalPlan): void {
  editingPlan.value = plan
  drawerVisible.value = true
}

function handleDrawerSaved(_plan: PersonalPlan, mode: 'create' | 'edit'): void {
  urgencyNow.value = Date.now()
  message.success(mode === 'create' ? '计划已创建' : '计划已更新')
}

//构造复选框无障碍读屏文案
function checkboxAriaLabel(plan: PersonalPlan): string {
  return plan.status === 'completed' ? `取消完成：${plan.title}` : `标记完成：${plan.title}`
}

//快捷切换计划完成状态
async function handleToggleComplete(plan: PersonalPlan, checked: boolean): Promise<void> {
  if (togglingIds.value.has(plan.id)) return

  const next = new Set(togglingIds.value)
  next.add(plan.id)
  togglingIds.value = next

  try {
    await todoStore.toggleComplete(plan, checked)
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

//打开与取消删除二次确认弹窗
function requestDelete(plan: PersonalPlan): void {
  deleteTarget.value = plan
}

function handleDeleteModalShowChange(nextShow: boolean): void {
  if (!nextShow && !deleting.value) {
    deleteTarget.value = null
  }
}

function cancelDelete(): void {
  if (deleting.value) return
  deleteTarget.value = null
}

//确认硬删除目标计划
async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) return

  deleting.value = true
  try {
    await todoStore.remove(target.id)
    if (editingPlan.value?.id === target.id) {
      drawerVisible.value = false
      editingPlan.value = null
    }
    deleteTarget.value = null
    message.success('计划已删除')
  } catch (error: unknown) {
    message.error(
      error instanceof PlanRepositoryError ? error.message : '删除计划失败，请稍后重试',
    )
  } finally {
    deleting.value = false
  }
}
//若删掉的正好是抽屉编辑项，顺手关闭抽屉防止引用已删除数据
</script>

<template>
  <UiPage class="todo-page-root">
    <div class="todo-page">
      <header class="todo-header">
        <div class="todo-header__intro">
          <UiText level="meta" tag="p" class="todo-eyebrow">PHOTSTATT / PERSONAL PLANS</UiText>
          <UiTitle level="display" tag="h1" class="todo-title">我的计划</UiTitle>
          <UiText level="support" tag="p" class="todo-subtitle">
            当前账号：{{ currentUserName }}
            <template v-if="authStore.currentEmail && authStore.displayName">
              （{{ authStore.currentEmail }}）
            </template>
            · 数据按邮箱隔离保存于本机浏览器。
          </UiText>
        </div>

        <div v-if="todoStore.plans.length > 0" class="todo-header__actions">
          <UiButton attr-type="button" type="primary" @click="openCreateDrawer">
            新建计划
          </UiButton>
        </div>
      </header>

      <section class="todo-stats" aria-label="计划统计">
        <div class="todo-stat">
          <UiText level="meta" tag="span" class="todo-stat__label">全部计划</UiText>
          <span class="ui-type-section todo-stat__value">{{ todoStore.totalCount }}</span>
        </div>
        <div class="todo-stat">
          <UiText level="meta" tag="span" class="todo-stat__label">待处理</UiText>
          <span class="ui-type-section todo-stat__value">{{ todoStore.pendingCount }}</span>
        </div>
        <div class="todo-stat">
          <UiText level="meta" tag="span" class="todo-stat__label">已完成</UiText>
          <span class="ui-type-section todo-stat__value">{{ todoStore.completedCount }}</span>
        </div>
      </section>

      <UiCard title="个人计划清单" :variant="listCardVariant" :popout="isSearchEmpty">
        <template #header-extra>
          <UiText level="meta" tag="span" class="todo-list-meta">
            <template v-if="isFiltering">
              筛选结果 {{ filteredPlans.length }} / 共 {{ todoStore.totalCount }} 条
            </template>
            <template v-else>
              按开始时间升序 · 待处理 {{ todoStore.pendingCount }} / 共 {{ todoStore.totalCount }}
            </template>
          </UiText>
        </template>

        <div
          v-if="todoStore.plans.length > 0"
          class="todo-toolbar"
          role="search"
          aria-label="计划检索与日期筛选"
        >
          <div class="todo-toolbar__keyword">
            <UiInput
              v-model="searchKeyword"
              type="search"
              clearable
              placeholder="按标题、内容描述或标签检索计划..."
              :input-props="{ 'aria-label': '按标题、内容描述或标签检索计划' }"
            />
          </div>

          <div class="todo-toolbar__date">
            <UiDatePicker
              v-model="filterDate"
              clearable
              format="yyyy-MM-dd"
              placeholder="按有效日期筛选"
            />
          </div>

          <UiButton
            v-if="isFiltering"
            attr-type="button"
            secondary
            class="todo-toolbar__reset"
            @click="clearFilters"
          >
            清空筛选
          </UiButton>
        </div>

        <div
          v-if="todoStore.plans.length > 0 && availableTags.length > 0"
          class="todo-tag-bar"
          role="group"
          aria-label="按自定义标签筛选"
        >
          <UiText level="meta" tag="span" class="todo-tag-bar__label">标签筛选</UiText>
          <div class="todo-tag-bar__list">
            <button
              type="button"
              class="ak-tag ui-tag ui-tag--small todo-tag-bar__all"
              :class="{ 'todo-tag-bar__all--active': selectedTag === null }"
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
              :active="selectedTag?.trim().toLowerCase() === tag.label.trim().toLowerCase()"
              @click="toggleTagFilter(tag.label)"
            />
          </div>
        </div>

        <UiSpin :show="todoStore.loading" description="正在加载个人计划...">
          <UiEmpty
            v-if="!todoStore.loading && todoStore.plans.length === 0"
            description="还没有个人计划，创建第一条待办开始安排时间吧。"
          >
            <template #extra>
              <UiButton attr-type="button" type="primary" @click="openCreateDrawer">
                新建计划
              </UiButton>
            </template>
          </UiEmpty>

          <StateCharacterCard
            v-else-if="!todoStore.loading && filteredPlans.length === 0"
            class="todo-search-empty"
            state="not_found"
            image-alt="未找到匹配项目表情包"
          >
            <template #actions>
              <UiButton attr-type="button" secondary @click="clearFilters"> 清空筛选 </UiButton>
            </template>
          </StateCharacterCard>

          <ul v-else class="todo-list">
            <li
              v-for="plan in filteredPlans"
              :key="plan.id"
              class="todo-item"
              :class="{
                'todo-item--muted': plan.status === 'completed' || plan.status === 'cancelled',
                'todo-item--overdue': getRowUrgency(plan) === 'overdue',
                'todo-item--deadline': getRowUrgency(plan) === 'deadline_soon',
              }"
            >
              <div class="todo-item__check">
                <UiCheckbox
                  :checked="plan.status === 'completed'"
                  :disabled="togglingIds.has(plan.id)"
                  :aria-label="checkboxAriaLabel(plan)"
                  @update:checked="(checked) => handleToggleComplete(plan, checked)"
                />
              </div>

              <div class="todo-item__body">
                <div class="todo-item__head">
                  <UiText
                    level="item"
                    tag="p"
                    :delete="plan.status === 'completed'"
                    class="todo-item__title"
                  >
                    {{ plan.title }}
                  </UiText>
                  <UiTag :type="PLAN_STATUS_TAG_TYPES[plan.status]" size="small">
                    {{ PLAN_STATUS_LABELS[plan.status] }}
                  </UiTag>
                  <UiTag v-if="getRowUrgency(plan) === 'overdue'" type="error" size="small">
                    已逾期
                  </UiTag>
                  <UiTag
                    v-else-if="getRowUrgency(plan) === 'deadline_soon'"
                    type="warning"
                    size="small"
                  >
                    24h 内截止
                  </UiTag>
                </div>

                <UiText level="meta" tag="p" class="todo-item__time">
                  {{ formatPlanRange(plan.startAt, plan.endAt) }}
                </UiText>

                <div
                  v-if="plan.tags.length > 0"
                  class="todo-item__tags"
                  aria-label="自定义标签"
                >
                  <PlanTagBadge
                    v-for="tag in plan.tags"
                    :key="tag.id"
                    :label="tag.label"
                    :color="tag.color"
                    clickable
                    :active="selectedTag?.trim().toLowerCase() === tag.label.trim().toLowerCase()"
                    :title="`按标签「${tag.label}」筛选`"
                    @click="toggleTagFilter(tag.label)"
                  />
                </div>

                <UiText v-if="plan.note" level="body" tag="p" class="todo-item__note">
                  {{ plan.note }}
                </UiText>

                <ul
                  v-if="plan.images.length > 0"
                  class="todo-item__images"
                  aria-label="计划图片附件"
                >
                  <li v-for="(image, imgIndex) in plan.images" :key="image.id">
                    <button
                      type="button"
                      class="todo-item__thumb-btn"
                      :aria-label="`查看大图：${image.name}`"
                      @click="openImagePreview(plan.images, imgIndex)"
                    >
                      <img
                        class="todo-item__thumb"
                        :src="image.src"
                        :alt="image.name"
                        loading="lazy"
                      />
                    </button>
                  </li>
                </ul>
              </div>

              <div class="todo-item__actions">
                <UiButton
                  attr-type="button"
                  size="small"
                  secondary
                  @click="openEditDrawer(plan)"
                >
                  编辑
                </UiButton>
                <UiButton
                  attr-type="button"
                  size="small"
                  type="error"
                  tertiary
                  @click="requestDelete(plan)"
                >
                  删除
                </UiButton>
              </div>
            </li>
          </ul>
        </UiSpin>
      </UiCard>

      <TodoEditorDrawer
        v-model:show="drawerVisible"
        :plan="editingPlan"
        @saved="handleDrawerSaved"
      />

      <UiModal
        :show="currentPreviewImage !== null"
        eyebrow="IMAGE PREVIEW"
        :title="currentPreviewImage?.name ?? '图片预览'"
        width="min(48rem, 96vw)"
        @update:show="(v) => !v && (previewVisible = false)"
      >
        <div v-if="currentPreviewImage" class="preview-stage">
          <img
            class="preview-stage__img"
            :src="currentPreviewImage.src"
            :alt="currentPreviewImage.name"
          />
        </div>

        <template #footer>
          <div class="preview-footer">
            <UiText level="meta" tag="span" class="preview-footer__counter">
              第 {{ previewIndex + 1 }} / {{ previewImages.length }} 张
            </UiText>
            <div class="preview-footer__actions">
              <UiButton
                v-if="previewImages.length > 1"
                attr-type="button"
                secondary
                @click="stepPreviewImage(-1)"
              >
                上一张
              </UiButton>
              <UiButton
                v-if="previewImages.length > 1"
                attr-type="button"
                secondary
                @click="stepPreviewImage(1)"
              >
                下一张
              </UiButton>
              <UiButton attr-type="button" type="primary" @click="previewVisible = false">
                关闭
              </UiButton>
            </div>
          </div>
        </template>
      </UiModal>

      <UiModal
        :show="deleteTarget !== null"
        eyebrow="DELETE PLAN"
        title="删除个人计划"
        :close-on-esc="!deleting"
        :close-on-mask-click="!deleting"
        :show-close="!deleting"
        @update:show="handleDeleteModalShowChange"
      >
        <div class="delete-modal__body">
          <UiText level="body" tag="p" class="delete-modal__text">
            确定要删除「{{ deleteTarget?.title }}」吗？
          </UiText>
          <UiText level="support" tag="p" class="delete-modal__warn">
            一期为硬删除，删除后该计划将从本机存储中移除且无法恢复。
          </UiText>
        </div>

        <template #footer>
          <div class="delete-modal__footer">
            <UiButton attr-type="button" secondary :disabled="deleting" @click="cancelDelete">
              取消
            </UiButton>
            <UiButton attr-type="button" type="error" :loading="deleting" @click="confirmDelete">
              确认删除
            </UiButton>
          </div>
        </template>
      </UiModal>
    </div>
  </UiPage>
</template>

<style scoped>
.todo-page-root {
  max-width: none;
  margin: 0;
  padding: 0;
}

.todo-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-6);
  width: min(64rem, 100%);
  margin: 0 auto;
  padding: var(--ui-space-6) var(--ui-space-5) var(--ui-space-8);
}

.todo-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--ui-space-4);
}

.todo-header__intro {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  min-width: 0;
}

.todo-eyebrow {
  margin: 0;
  color: var(--ui-color-accent);
}

.todo-title {
  margin: 0;
}

.todo-subtitle {
  margin: 0;
  color: var(--ui-color-muted);
}

.todo-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-3);
}

.todo-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-space-3);
}

.todo-stat {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  padding: var(--ui-space-4);
  background: var(--ui-surface-panel);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
}

.todo-stat__label {
  color: var(--ui-color-muted);
}

.todo-stat__value {
  color: var(--ui-color-text-on-light);
}

.todo-list-meta {
  color: var(--ui-color-muted);
}

.todo-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-3);
  margin-bottom: var(--ui-space-4);
  padding-bottom: var(--ui-space-4);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.todo-toolbar__keyword {
  flex: 1 1 16rem;
  min-width: 0;
}

.todo-toolbar__date {
  flex: 0 1 13rem;
  min-width: 11rem;
}

.todo-toolbar__reset {
  flex: none;
}

.todo-tag-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2) var(--ui-space-3);
  margin-bottom: var(--ui-space-4);
  padding-bottom: var(--ui-space-3);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.todo-tag-bar__label {
  flex: none;
  color: var(--ui-color-muted);
}

.todo-tag-bar__list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
}

.todo-tag-bar__all {
  --ak-tag-signal: var(--ui-color-disabled);
  border-radius: var(--ui-radius, 0);
  cursor: pointer;
  transition:
    background-color var(--ui-motion-fast) var(--ui-ease-standard),
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    transform var(--ui-motion-fast) var(--ui-ease-standard);
}

.todo-tag-bar__all:hover {
  --ak-tag-signal: var(--ui-color-accent);
  border-color: var(--ui-color-accent);
  transform: translateY(-1px);
}

.todo-tag-bar__all--active {
  --ak-tag-signal: var(--ui-color-accent);
  --ak-tag-surface: var(--ui-color-accent);
  --ak-tag-text: #f3f4ef;
  border-color: var(--ui-color-accent);
}

.todo-tag-bar__all--active::before {
  background: color-mix(in srgb, #f3f4ef 85%, transparent);
}

.todo-search-empty {
  margin-top: var(--ui-space-2);
}

.todo-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.todo-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--ui-space-4);
  padding: var(--ui-space-4) 0;
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.todo-item:first-child {
  padding-top: 0;
}

.todo-item:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.todo-item--muted .todo-item__title,
.todo-item--muted .todo-item__note {
  color: var(--ui-color-muted);
}

.todo-item--overdue {
  padding-left: var(--ui-space-3);
  border-left: var(--ui-border-width-strong) solid var(--ui-color-danger);
}

.todo-item--deadline {
  padding-left: var(--ui-space-3);
  border-left: var(--ui-border-width-strong) solid var(--ui-color-warning);
}

.todo-item__check {
  padding-top: var(--ui-space-1);
}

.todo-item__body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  min-width: 0;
}

.todo-item__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
}

.todo-item__title {
  margin: 0;
  word-break: break-word;
}

.todo-item__time {
  margin: 0;
  color: var(--ui-color-muted);
}

.todo-item__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
  margin-top: var(--ui-space-1);
}

.todo-item__note {
  margin: var(--ui-space-1) 0 0;
  color: var(--ui-color-muted-strong);
  white-space: pre-wrap;
  word-break: break-word;
}

.todo-item__images {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ui-space-2);
  margin: var(--ui-space-2) 0 0;
  padding: 0;
  list-style: none;
}

.todo-item__thumb-btn {
  display: block;
  width: 3.75rem;
  height: 3.75rem;
  padding: 0;
  overflow: hidden;
  border: var(--ui-border-width) solid var(--ui-color-line-strong);
  border-radius: var(--ui-radius, 0);
  background: var(--ui-surface-subtle);
  cursor: zoom-in;
  transition:
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    transform var(--ui-motion-fast) var(--ui-ease-standard);
}

.todo-item__thumb-btn:hover {
  border-color: var(--ui-color-accent);
  transform: translateY(-1px);
}

.todo-item__thumb-btn:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: 2px;
}

.todo-item__thumb {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.todo-item__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
}

.delete-modal__body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
}

.delete-modal__text {
  margin: 0;
  color: var(--ui-color-text-on-dark);
}

.delete-modal__warn {
  margin: 0;
  color: color-mix(in srgb, var(--ui-color-text-on-dark) 72%, transparent);
}

.delete-modal__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--ui-space-3);
  width: 100%;
}

.preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 14rem;
  max-height: 68vh;
  padding: var(--ui-space-2);
  border: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 16%, transparent);
  border-radius: var(--ui-radius, 0);
  background: color-mix(in srgb, var(--ui-color-ink) 72%, #000);
  overflow: hidden;
}

.preview-stage__img {
  display: block;
  max-width: 100%;
  max-height: 64vh;
  object-fit: contain;
}

.preview-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-3);
  width: 100%;
}

.preview-footer__counter {
  color: color-mix(in srgb, var(--ui-color-text-on-dark) 72%, transparent);
}

.preview-footer__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ui-space-2);
}

@media (max-width: 640px) {
  .todo-page {
    padding: var(--ui-space-5) var(--ui-space-4) var(--ui-space-7);
  }

  .todo-stats {
    grid-template-columns: 1fr;
  }

  .todo-toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .todo-toolbar__keyword,
  .todo-toolbar__date,
  .todo-toolbar__reset {
    flex: none;
    width: 100%;
    min-width: 0;
  }

  .todo-item {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .todo-item__actions {
    grid-column: 2;
    margin-top: var(--ui-space-2);
  }
}
</style>
