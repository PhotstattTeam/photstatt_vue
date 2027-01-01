<script setup lang="ts">
//计划任务编辑器：支持任务增删改、三态切换、排序、可选负责人与 5 分钟刻度截止时间
//项目计划只读结构模式下支持按任务负责人收口状态更新权限，禁止改标题、增删或重排。

import { computed, ref } from 'vue'
import { UiButton, UiIcon, UiInput, UiSelect, UiTag, UiText, type UiSelectOption } from 'photstatt-ui'
import { UiDateTimePicker } from 'photstatt-ui/date-picker'
import 'photstatt-ui/date-picker.css'

import {
  MAX_PLAN_TASK_COUNT,
  MAX_PLAN_TASK_TITLE_LENGTH,
  PLAN_TASK_STATUSES,
  PLAN_TASK_STATUS_LABELS,
  type PlanMemberOption,
  type PlanTask,
  type PlanTaskStatus,
} from '@/types/TodoConstant'
import { countCodePoints, normalizeEmail } from '@/utils/account-rules'
import {
  countCompletedTasks,
  createPlanAssetId,
  isPlanTaskStatus,
  normalizeTitle,
} from '@/utils/plan'
import { floorToFiveMinutes, formatPlanDateTime } from '@/utils/time'

//定义时间刻度常量、组件入参与事件
const MINUTE_STEP = 5
const UNASSIGNED_TASK_VALUE = '__unassigned__'

const props = withDefaults(
  defineProps<{
    modelValue: PlanTask[]
    disabled?: boolean
    readOnlyStructure?: boolean
    showAssignee?: boolean
    assigneeOptions?: readonly PlanMemberOption[]
    currentUserEmail?: string
    restrictStatusToOwnTasks?: boolean
  }>(),
  {
    disabled: false,
    readOnlyStructure: false,
    showAssignee: false,
    assigneeOptions: () => [],
    currentUserEmail: '',
    restrictStatusToOwnTasks: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [tasks: PlanTask[]]
  interact: []
}>()

//维护新增任务草稿、校验提示、截止时间展开项与完成数统计
const draftTitle = ref('')
const draftError = ref('')
const expandedDueTaskId = ref<string | null>(null)

const taskStatusOptions: UiSelectOption[] = PLAN_TASK_STATUSES.map((status) => ({
  label: PLAN_TASK_STATUS_LABELS[status],
  value: status,
}))

const stats = computed(() => countCompletedTasks(props.modelValue))
const reachedMaxTasks = computed(() => props.modelValue.length >= MAX_PLAN_TASK_COUNT)
const normalizedCurrentEmail = computed(() => normalizeEmail(props.currentUserEmail))

//汇总任务负责人展示名映射与下拉选项（保留已绑定但不在候选列表中的邮箱）
const assigneeNameMap = computed(() => {
  const map = new Map<string, string>()
  for (const member of props.assigneeOptions) {
    const email = normalizeEmail(member.email)
    if (!email) continue
    const label = member.displayName?.trim() ? `${member.displayName.trim()} (${email})` : email
    map.set(email, label)
  }
  return map
})

function buildAssigneeSelectOptions(task: PlanTask): UiSelectOption[] {
  const options: UiSelectOption[] = [{ label: '未指定负责人', value: UNASSIGNED_TASK_VALUE }]
  const seen = new Set<string>()
  for (const [email, label] of assigneeNameMap.value.entries()) {
    seen.add(email)
    options.push({ label, value: email })
  }
  const currentAssignee = task.assigneeEmail ? normalizeEmail(task.assigneeEmail) : ''
  if (currentAssignee && !seen.has(currentAssignee)) {
    options.push({ label: currentAssignee, value: currentAssignee })
  }
  return options
}

function isOwnTask(task: PlanTask): boolean {
  if (!normalizedCurrentEmail.value || !task.assigneeEmail) return false
  return normalizeEmail(task.assigneeEmail) === normalizedCurrentEmail.value
}

function canEditTaskStatus(task: PlanTask): boolean {
  if (props.disabled) return false
  if (!props.restrictStatusToOwnTasks) return true
  return isOwnTask(task)
}

function formatTaskAssignee(task: PlanTask): string {
  const email = task.assigneeEmail ? normalizeEmail(task.assigneeEmail) : ''
  if (!email) return '未指定负责人'
  return assigneeNameMap.value.get(email) ?? email
}

//重排任务连续索引与暴露抽屉关闭重置方法
function reindex(tasks: readonly PlanTask[]): PlanTask[] {
  return tasks.map((task, index) => ({
    ...task,
    order: index,
  }))
}

function reset(): void {
  draftTitle.value = ''
  draftError.value = ''
  expandedDueTaskId.value = null
}

defineExpose({ reset })

//校验并追加新任务到列表末尾
function handleAddTask(): void {
  if (props.disabled || props.readOnlyStructure) return
  emit('interact')
  draftError.value = ''

  if (reachedMaxTasks.value) {
    draftError.value = `单条计划最多包含 ${MAX_PLAN_TASK_COUNT} 个任务`
    return
  }

  const title = normalizeTitle(draftTitle.value)
  if (!title) {
    draftError.value = '请输入任务标题'
    return
  }
  if (countCodePoints(title) > MAX_PLAN_TASK_TITLE_LENGTH) {
    draftError.value = `任务标题不能超过 ${MAX_PLAN_TASK_TITLE_LENGTH} 个字符`
    return
  }

  const nextTask: PlanTask = {
    id: createPlanAssetId('task'),
    title,
    status: 'todo',
    order: props.modelValue.length,
    dueAt: null,
  }

  emit('update:modelValue', reindex([...props.modelValue, nextTask]))
  draftTitle.value = ''
}

//拦截中文输入法组合态回车，避免确认候选词时误提交任务
function handleDraftTaskEnter(event: KeyboardEvent): void {
  if (event.isComposing) return
  event.preventDefault()
  handleAddTask()
}

//更新单条任务字段（状态、标题与 5 分钟刻度截止时间）
function updateTask(id: string, patch: Partial<PlanTask>): void {
  if (props.disabled) return
  emit('interact')
  const next = props.modelValue.map((task) => (task.id === id ? { ...task, ...patch } : task))
  emit('update:modelValue', reindex(next))
}

function handleStatusChange(id: string, value: unknown): void {
  if (!isPlanTaskStatus(value)) return
  const target = props.modelValue.find((task) => task.id === id)
  if (!target || !canEditTaskStatus(target)) return
  updateTask(id, { status: value as PlanTaskStatus })
}

function handleAssigneeChange(id: string, value: unknown): void {
  if (props.readOnlyStructure) return
  const raw = typeof value === 'string' ? value.trim() : ''
  const nextEmail = !raw || raw === UNASSIGNED_TASK_VALUE ? null : normalizeEmail(raw)
  updateTask(id, { assigneeEmail: nextEmail })
}

function handleTitleInput(id: string, value: string): void {
  if (props.readOnlyStructure) return
  updateTask(id, { title: value })
}

function handleDueAtChange(id: string, value: number | null): void {
  if (props.readOnlyStructure) return
  updateTask(id, {
    dueAt: typeof value === 'number' && Number.isFinite(value) ? floorToFiveMinutes(value) : null,
  })
}

//调整任务顺序、删除任务与展开截止时间选择器
function handleMove(index: number, direction: 'up' | 'down'): void {
  if (props.disabled || props.readOnlyStructure) return
  const targetIndex = direction === 'up' ? index - 1 : index + 1
  if (targetIndex < 0 || targetIndex >= props.modelValue.length) return
  emit('interact')

  const next = [...props.modelValue]
  const current = next[index]!
  next[index] = next[targetIndex]!
  next[targetIndex] = current
  emit('update:modelValue', reindex(next))
}

function handleRemove(id: string): void {
  if (props.disabled || props.readOnlyStructure) return
  emit('interact')
  if (expandedDueTaskId.value === id) {
    expandedDueTaskId.value = null
  }
  emit(
    'update:modelValue',
    reindex(props.modelValue.filter((task) => task.id !== id)),
  )
}

function toggleDuePicker(id: string): void {
  expandedDueTaskId.value = expandedDueTaskId.value === id ? null : id
}
</script>

<template>
  <div class="plan-task-editor flex w-full flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <UiText level="meta" tag="span" class="text-on-dark/70!">
        已完成 {{ stats.completed }} / 共 {{ stats.total }} 项任务
      </UiText>
      <UiText v-if="draftError" level="support" tag="span" class="text-danger!">
        {{ draftError }}
      </UiText>
    </div>

    <div v-if="!readOnlyStructure" class="flex items-center gap-2">
      <div class="min-w-0 flex-1">
        <UiInput
          v-model="draftTitle"
          size="small"
          :maxlength="MAX_PLAN_TASK_TITLE_LENGTH"
          :disabled="disabled || reachedMaxTasks"
          placeholder="输入任务标题后按回车或点击添加"
          :input-props="{ 'aria-label': '新增计划任务标题' }"
          @update:model-value="draftError = ''"
          @keydown.enter="handleDraftTaskEnter"
        />
      </div>
      <UiButton
        attr-type="button"
        size="small"
        secondary
        :disabled="disabled || reachedMaxTasks || !draftTitle.trim()"
        @click="handleAddTask"
      >
        添加任务
      </UiButton>
    </div>

    <UiText
      v-if="modelValue.length === 0"
      level="support"
      tag="p"
      class="m-0 border border-dashed border-on-dark/20 bg-on-dark/4 px-3 py-2 text-on-dark/70!"
    >
      暂无子任务。添加任务后，计划进度默认按“已完成任务数 / 总任务数”自动计算。
    </UiText>

    <ul
      v-else
      class="m-0 flex list-none flex-col divide-y divide-on-dark/12 border border-on-dark/20 bg-on-dark/4 p-0"
      aria-label="计划任务列表"
    >
      <li
        v-for="(task, index) in modelValue"
        :key="task.id"
        class="plan-task-item flex flex-col gap-2 px-3 py-2.5"
      >
        <div class="flex flex-wrap items-center gap-2">
          <div class="w-[6.5rem] flex-none">
            <UiSelect
              size="small"
              :value="task.status"
              :options="taskStatusOptions"
              :disabled="!canEditTaskStatus(task)"
              :aria-label="`任务状态：${task.title}`"
              @update:value="(val) => handleStatusChange(task.id, val)"
            />
          </div>

          <div class="min-w-[8rem] flex-1">
            <UiInput
              v-if="!readOnlyStructure"
              size="small"
              :model-value="task.title"
              :maxlength="MAX_PLAN_TASK_TITLE_LENGTH"
              :disabled="disabled"
              :input-props="{ 'aria-label': `任务标题 ${index + 1}` }"
              @update:model-value="(val) => handleTitleInput(task.id, String(val ?? ''))"
            />
            <UiText
              v-else
              level="body"
              tag="span"
              :delete="task.status === 'completed'"
              class="block break-words text-on-dark!"
            >
              {{ task.title }}
            </UiText>
          </div>

          <div v-if="!readOnlyStructure" class="flex flex-none items-center gap-1">
            <UiButton
              attr-type="button"
              size="small"
              tertiary
              :disabled="disabled"
              :aria-label="`设置任务截止时间：${task.title}`"
              :aria-expanded="expandedDueTaskId === task.id"
              @click="toggleDuePicker(task.id)"
            >
              {{ expandedDueTaskId === task.id ? '收起' : task.dueAt ? '改截止' : '截止' }}
            </UiButton>
            <UiButton
              attr-type="button"
              size="small"
              tertiary
              :disabled="disabled || index === 0"
              :aria-label="`上移任务：${task.title}`"
              @click="handleMove(index, 'up')"
            >
              <template #icon>
                <UiIcon name="arrow-up" :size="14" />
              </template>
            </UiButton>
            <UiButton
              attr-type="button"
              size="small"
              tertiary
              :disabled="disabled || index === modelValue.length - 1"
              :aria-label="`下移任务：${task.title}`"
              @click="handleMove(index, 'down')"
            >
              <template #icon>
                <UiIcon name="arrow-down" :size="14" />
              </template>
            </UiButton>
            <UiButton
              attr-type="button"
              size="small"
              type="error"
              tertiary
              :disabled="disabled"
              :aria-label="`删除任务：${task.title}`"
              @click="handleRemove(task.id)"
            >
              <template #icon>
                <UiIcon name="trash" :size="14" />
              </template>
            </UiButton>
          </div>
        </div>

        <div
          v-if="showAssignee && !readOnlyStructure"
          class="flex flex-wrap items-center gap-2 pl-1"
        >
          <UiText level="meta" tag="span" class="flex-none text-on-dark/70!">负责人</UiText>
          <div class="min-w-[11rem] flex-1">
            <UiSelect
              size="small"
              :value="task.assigneeEmail ? normalizeEmail(task.assigneeEmail) : UNASSIGNED_TASK_VALUE"
              :options="buildAssigneeSelectOptions(task)"
              :disabled="disabled"
              :aria-label="`任务负责人：${task.title}`"
              @update:value="(val) => handleAssigneeChange(task.id, val)"
            />
          </div>
        </div>
        <div
          v-else-if="showAssignee && readOnlyStructure"
          class="flex flex-wrap items-center gap-2 pl-1"
        >
          <UiText level="meta" tag="span" class="text-on-dark/70!">
            负责人：{{ formatTaskAssignee(task) }}
          </UiText>
          <UiTag v-if="isOwnTask(task)" size="small" type="info">我</UiTag>
          <UiText
            v-else-if="restrictStatusToOwnTasks"
            level="meta"
            tag="span"
            class="text-on-dark/55!"
          >
            仅负责人可改
          </UiText>
        </div>

        <div v-if="!readOnlyStructure && expandedDueTaskId === task.id" class="pl-1">
          <UiDateTimePicker
            size="small"
            :model-value="task.dueAt"
            :minute-step="MINUTE_STEP"
            clearable
            :disabled="disabled"
            placeholder="可选：设置任务截止时间（5 分钟刻度）"
            trigger-label="任务截止时间"
            @update:model-value="(val) => handleDueAtChange(task.id, val)"
          />
        </div>
        <UiText
          v-else-if="typeof task.dueAt === 'number' && Number.isFinite(task.dueAt)"
          level="meta"
          tag="span"
          class="pl-1 text-on-dark/70!"
        >
          截止：{{ formatPlanDateTime(task.dueAt) }}
        </UiText>
      </li>
    </ul>
  </div>
</template>
