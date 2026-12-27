<script setup lang="ts">
//个人计划新建与编辑抽屉：负责表单校验、计划组、进度联动、任务编辑、标签附图与项目计划只读边界
//自定义标签、任务列表与图片附件交互分别委托给 PlanTagEditor、PlanTaskEditor 与 PlanImageAttachments。

import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  UiAlert,
  UiButton,
  UiDrawer,
  UiForm,
  UiFormItem,
  UiInput,
  UiInputNumber,
  UiSelect,
  UiSlider,
  UiTag,
  UiText,
  type FormInst,
  type FormRules,
  type UiSelectOption,
} from 'photstatt-ui'
import { UiDateTimePicker } from 'photstatt-ui/date-picker'
import 'photstatt-ui/date-picker.css'

import { PlanRepositoryError } from '@/repositories/plan-repository'
import { useTodoStore } from '@/stores/todo'
import {
  MAX_PLAN_NOTE_LENGTH,
  MAX_PLAN_TITLE_LENGTH,
  PLAN_STATUS_LABELS,
  PLAN_STATUSES,
  UNGROUPED_PLAN_GROUP_ID,
  type PersonalPlan,
  type PersonalPlanInput,
  type PersonalWorkspacePlan,
  type PlanImage,
  type PlanStatus,
  type PlanTag,
  type PlanTask,
} from '@/types/TodoConstant'
import { countCodePoints } from '@/utils/account-rules'
import {
  applyManualProgress,
  calculateTaskProgress,
  clampPlanProgress,
  collectUniquePlanTags,
  isPlanStatus,
  normalizeNote,
  normalizeTitle,
  resolvePlanProgress,
  restoreAutoProgress,
} from '@/utils/plan'
import { defaultPlanRange, floorToFiveMinutes, isValidPlanRange } from '@/utils/time'
import PlanImageAttachments from './PlanImageAttachments.vue'
import PlanTagBadge from './PlanTagBadge.vue'
import PlanTagEditor from './PlanTagEditor.vue'
import PlanTaskEditor from './PlanTaskEditor.vue'

export interface TodoEditorInitialDraft {
  startAt?: number
  endAt?: number
  groupId?: string | null
}

const MINUTE_STEP = 5

const props = withDefaults(
  defineProps<{
    show: boolean
    plan: PersonalWorkspacePlan | null
    initialDraft?: TodoEditorInitialDraft | null
  }>(),
  {
    initialDraft: null,
  },
)

const emit = defineEmits<{
  'update:show': [value: boolean]
  saved: [plan: PersonalPlan, mode: 'create' | 'edit']
  'update-project-plan': [
    payload: {
      id: string
      status: PlanStatus
      progress: number
      progressManualOverride: boolean
      tasks: PlanTask[]
    },
  ]
}>()

const todoStore = useTodoStore()
const formRef = ref<FormInst | null>(null)
const tagEditorRef = ref<InstanceType<typeof PlanTagEditor> | null>(null)
const taskEditorRef = ref<InstanceType<typeof PlanTaskEditor> | null>(null)
const imageAttachmentsRef = ref<InstanceType<typeof PlanImageAttachments> | null>(null)
const submitting = ref(false)
const submitError = ref('')
const imageProcessing = ref(false)
let isUnmounted = false
let submitSeq = 0
let syncingForm = false

const statusOptions: UiSelectOption[] = PLAN_STATUSES.map((status) => ({
  label: PLAN_STATUS_LABELS[status],
  value: status,
}))

const groupOptions = computed<UiSelectOption[]>(() => [
  { label: '未分组', value: UNGROUPED_PLAN_GROUP_ID },
  ...todoStore.groups.map((group) => ({
    label: group.name,
    value: group.id,
  })),
])

const form = reactive<{
  title: string
  note: string
  startAt: number | null
  endAt: number | null
  status: PlanStatus
  groupId: string
  progress: number
  progressManualOverride: boolean
  tasks: PlanTask[]
  tags: PlanTag[]
  images: PlanImage[]
}>({
  title: '',
  note: '',
  startAt: null,
  endAt: null,
  status: 'not_started',
  groupId: UNGROUPED_PLAN_GROUP_ID,
  progress: 0,
  progressManualOverride: false,
  tasks: [],
  tags: [],
  images: [],
})

const isEditMode = computed(() => props.plan !== null)
const isProjectPlan = computed(() => props.plan?.source === 'project')
const drawerEyebrow = computed(() => {
  if (isProjectPlan.value) return 'PROJECT PLAN'
  return isEditMode.value ? 'EDIT PLAN' : 'NEW PLAN'
})
const drawerTitle = computed(() => {
  if (isProjectPlan.value) return '项目计划详情'
  return isEditMode.value ? '编辑个人计划' : '新建个人计划'
})
const submitLabel = computed(() => {
  if (isProjectPlan.value) return '更新状态与进度'
  return isEditMode.value ? '保存修改' : '创建计划'
})
const historyTags = computed(() => collectUniquePlanTags(todoStore.plans))
const autoTaskProgress = computed(() => calculateTaskProgress(form.tasks))

//打开抽屉或切换目标计划时同步表单并重置子编辑器草稿
async function syncFormFromProps(): Promise<void> {
  syncingForm = true
  submitting.value = false
  submitError.value = ''
  imageProcessing.value = false
  tagEditorRef.value?.reset()
  taskEditorRef.value?.reset()
  imageAttachmentsRef.value?.reset()

  if (props.plan) {
    form.title = props.plan.title
    form.note = props.plan.note
    form.startAt = props.plan.startAt
    form.endAt = props.plan.endAt
    form.status = props.plan.status
    const existingGroupId =
      props.plan.source === 'personal' &&
      props.plan.groupId &&
      todoStore.groupMap.has(props.plan.groupId)
        ? props.plan.groupId
        : UNGROUPED_PLAN_GROUP_ID
    form.groupId = existingGroupId
    form.tasks = (props.plan.tasks ?? []).map((task) => ({ ...task }))
    form.progressManualOverride = props.plan.progressManualOverride === true
    form.progress = resolvePlanProgress(
      form.tasks,
      props.plan.progress,
      form.progressManualOverride,
    )
    form.tags = (props.plan.tags ?? []).map((tag) => ({ ...tag }))
    form.images = (props.plan.images ?? []).map((image) => ({ ...image }))
  } else {
    const range = defaultPlanRange()
    const draft = props.initialDraft
    const draftStart =
      typeof draft?.startAt === 'number' && Number.isFinite(draft.startAt)
        ? floorToFiveMinutes(draft.startAt)
        : range.startAt
    const draftEnd =
      typeof draft?.endAt === 'number' && Number.isFinite(draft.endAt)
        ? floorToFiveMinutes(draft.endAt)
        : range.endAt
    const validDraftRange = isValidPlanRange(draftStart, draftEnd)
    const draftGroupId =
      draft?.groupId && todoStore.groupMap.has(draft.groupId)
        ? draft.groupId
        : UNGROUPED_PLAN_GROUP_ID

    form.title = ''
    form.note = ''
    form.startAt = validDraftRange ? draftStart : range.startAt
    form.endAt = validDraftRange ? draftEnd : range.endAt
    form.status = 'not_started'
    form.groupId = draftGroupId
    form.progress = 0
    form.progressManualOverride = false
    form.tasks = []
    form.tags = []
    form.images = []
  }

  await nextTick()
  syncingForm = false
  if (isUnmounted) return
  formRef.value?.restoreValidation()
}

watch(
  [() => props.show, () => props.plan, () => props.initialDraft],
  ([visible]) => {
    if (!visible) {
      submitSeq += 1
      submitting.value = false
      submitError.value = ''
      imageProcessing.value = false
      tagEditorRef.value?.reset()
      taskEditorRef.value?.reset()
      imageAttachmentsRef.value?.reset()
      return
    }
    void syncFormFromProps()
  },
  { immediate: true },
)

//打开期间若当前选中的自建计划组被外部（如跨标签页）删除，自动回退到“未分组”
watch(
  () => todoStore.groupMap,
  (map) => {
    if (!props.show || isProjectPlan.value) return
    if (form.groupId !== UNGROUPED_PLAN_GROUP_ID && !map.has(form.groupId)) {
      form.groupId = UNGROUPED_PLAN_GROUP_ID
    }
  },
)

onBeforeUnmount(() => {
  isUnmounted = true
  submitSeq += 1
})

const rules: FormRules = {
  title: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const normalized = typeof value === 'string' ? normalizeTitle(value) : ''
        const length = countCodePoints(normalized)
        if (length < 1) return new Error('请输入计划标题')
        if (length > MAX_PLAN_TITLE_LENGTH) {
          return new Error(`标题不能超过 ${MAX_PLAN_TITLE_LENGTH} 个字符`)
        }
        return true
      },
    },
  ],
  startAt: [
    {
      required: true,
      trigger: ['change', 'blur'],
      validator: (_rule, value) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          return new Error('请选择开始时间')
        }
        return true
      },
    },
  ],
  endAt: [
    {
      required: true,
      trigger: ['change', 'blur'],
      validator: (_rule, value) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          return new Error('请选择结束时间')
        }
        if (typeof form.startAt === 'number' && Number.isFinite(form.startAt)) {
          const flooredStart = floorToFiveMinutes(form.startAt)
          const flooredEnd = floorToFiveMinutes(value)
          if (!isValidPlanRange(flooredStart, flooredEnd)) {
            return new Error('结束时间必须晚于开始时间（按 5 分钟刻度计算）')
          }
        }
        return true
      },
    },
  ],
  status: [
    {
      required: true,
      trigger: ['change', 'blur'],
      validator: (_rule, value) => {
        if (!isPlanStatus(value)) {
          return new Error('请选择合法的计划状态')
        }
        return true
      },
    },
  ],
  note: [
    {
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const normalized = typeof value === 'string' ? normalizeNote(value) : ''
        if (countCodePoints(normalized) > MAX_PLAN_NOTE_LENGTH) {
          return new Error(`内容描述不能超过 ${MAX_PLAN_NOTE_LENGTH} 个字符`)
        }
        return true
      },
    },
  ],
}

watch(
  () => form.startAt,
  () => {
    if (syncingForm || !props.show || form.endAt === null) return
    void formRef.value?.validate(undefined, ['endAt']).catch(() => {})
  },
)

function handleStatusChange(value: unknown): void {
  submitError.value = ''
  if (isPlanStatus(value)) {
    form.status = value
  }
}

function handleGroupChange(value: unknown): void {
  submitError.value = ''
  if (typeof value === 'string' && value.trim()) {
    form.groupId = value
  } else {
    form.groupId = UNGROUPED_PLAN_GROUP_ID
  }
}

function handleManualProgressChange(value: number | null): void {
  submitError.value = ''
  if (typeof value !== 'number' || !Number.isFinite(value)) return
  const next = applyManualProgress(value)
  form.progress = next.progress
  form.progressManualOverride = next.progressManualOverride
}

function handleRestoreAutoProgress(): void {
  submitError.value = ''
  const next = restoreAutoProgress(form.tasks, form.progress)
  form.progress = next.progress
  form.progressManualOverride = next.progressManualOverride
}

function handleTasksChange(nextTasks: PlanTask[]): void {
  submitError.value = ''
  form.tasks = nextTasks
  if (!form.progressManualOverride) {
    form.progress = resolvePlanProgress(nextTasks, form.progress, false)
  }
}

function handleShowChange(nextShow: boolean): void {
  if (submitting.value && !nextShow) return
  emit('update:show', nextShow)
}

function handleCancel(): void {
  handleShowChange(false)
}

async function handleSubmit(): Promise<void> {
  if (submitting.value || imageProcessing.value) return
  submitError.value = ''

  if (isProjectPlan.value && props.plan) {
    emit('update-project-plan', {
      id: props.plan.id,
      status: form.status,
      progress: clampPlanProgress(form.progress, 0),
      progressManualOverride: form.progressManualOverride,
      tasks: form.tasks.map((task, index) => ({
        ...task,
        order: index,
      })),
    })
    emit('update:show', false)
    return
  }

  try {
    await formRef.value?.validate()
  } catch {
    return
  }

  if (form.startAt === null || form.endAt === null) {
    submitError.value = '请选择完整的开始和结束时间'
    return
  }

  const normalizedTasks = form.tasks.map((task, index) => ({
    ...task,
    title: normalizeTitle(task.title),
    order: index,
  }))
  if (normalizedTasks.some((task) => !task.title)) {
    submitError.value = '存在空的计划任务标题，请补全或删除该任务'
    return
  }

  const input: PersonalPlanInput = {
    title: normalizeTitle(form.title),
    note: normalizeNote(form.note),
    startAt: floorToFiveMinutes(form.startAt),
    endAt: floorToFiveMinutes(form.endAt),
    status: form.status,
    groupId: form.groupId === UNGROUPED_PLAN_GROUP_ID ? null : form.groupId,
    progress: resolvePlanProgress(normalizedTasks, form.progress, form.progressManualOverride),
    progressManualOverride: form.progressManualOverride,
    tasks: normalizedTasks,
    tags: form.tags.map((tag) => ({ ...tag })),
    images: form.images.map((image) => ({ ...image })),
  }

  const seq = ++submitSeq
  submitting.value = true
  try {
    if (props.plan) {
      const updated = await todoStore.update(props.plan.id, input)
      if (isUnmounted || seq !== submitSeq || !props.show) return
      emit('saved', updated, 'edit')
    } else {
      const created = await todoStore.create(input)
      if (isUnmounted || seq !== submitSeq || !props.show) return
      emit('saved', created, 'create')
    }
    emit('update:show', false)
  } catch (error: unknown) {
    if (isUnmounted || seq !== submitSeq || !props.show) return
    submitError.value =
      error instanceof PlanRepositoryError ? error.message : '保存计划失败，请稍后重试'
  } finally {
    if (seq === submitSeq) {
      submitting.value = false
    }
  }
}
</script>

<template>
  <UiDrawer
    :show="show"
    :eyebrow="drawerEyebrow"
    :title="drawerTitle"
    placement="right"
    width="min(34rem, 100vw)"
    :close-on-esc="!submitting"
    :close-on-mask-click="!submitting"
    :show-close="!submitting"
    @update:show="handleShowChange"
  >
    <div class="flex flex-col gap-4" @click.stop>
      <UiAlert
        v-if="isProjectPlan"
        class="mb-1"
        type="info"
        title="项目计划只读边界"
        description="项目计划的标题、起止时间与提示需由项目管理员调整；你可在此更新状态、进度与任务完成情况。"
      />

      <UiAlert
        v-if="submitError"
        class="mb-1"
        type="error"
        title="无法保存计划"
        :description="submitError"
      />

      <UiForm
        ref="formRef"
        :model="form"
        :rules="rules"
        label-placement="top"
        :disabled="submitting"
        @submit.prevent="handleSubmit"
      >
        <UiFormItem label="标题" path="title" required>
          <UiInput
            v-model="form.title"
            :maxlength="MAX_PLAN_TITLE_LENGTH"
            clearable
            :disabled="submitting || isProjectPlan"
            placeholder="请输入计划标题（1–200 字）"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiFormItem label="开始时间" path="startAt" required>
          <UiDateTimePicker
            v-model="form.startAt"
            :minute-step="MINUTE_STEP"
            clearable
            :disabled="submitting || isProjectPlan"
            placeholder="请选择开始时间"
            trigger-label="开始时间"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiFormItem label="结束时间" path="endAt" required>
          <UiDateTimePicker
            v-model="form.endAt"
            :minute-step="MINUTE_STEP"
            clearable
            :disabled="submitting || isProjectPlan"
            placeholder="请选择结束时间"
            trigger-label="结束时间"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiFormItem label="状态" path="status" required>
          <UiSelect
            :value="form.status"
            :options="statusOptions"
            placeholder="请选择计划状态"
            @update:value="handleStatusChange"
          />
        </UiFormItem>

        <UiFormItem v-if="!isProjectPlan" label="所属计划组" path="groupId">
          <UiSelect
            :value="form.groupId"
            :options="groupOptions"
            :disabled="submitting"
            placeholder="请选择所属计划组"
            @update:value="handleGroupChange"
          />
        </UiFormItem>

        <UiFormItem label="计划进度（0–100%）" path="progress">
          <div class="plan-progress-field flex w-full flex-col gap-2">
            <div class="flex flex-wrap items-center gap-3">
              <div class="min-w-[10rem] flex-1">
                <UiSlider
                  :value="form.progress"
                  :min="0"
                  :max="100"
                  :step="1"
                  :disabled="submitting"
                  @update:value="handleManualProgressChange"
                />
              </div>
              <div class="w-[5.75rem] flex-none">
                <UiInputNumber
                  size="small"
                  :value="form.progress"
                  :min="0"
                  :max="100"
                  :step="5"
                  :precision="0"
                  :disabled="submitting"
                  @update:value="handleManualProgressChange"
                />
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <UiTag
                  v-if="form.progressManualOverride"
                  size="small"
                  type="warning"
                >
                  已手动覆盖
                </UiTag>
                <UiTag
                  v-else-if="autoTaskProgress !== null"
                  size="small"
                  type="info"
                >
                  按任务自动计算（{{ autoTaskProgress }}%）
                </UiTag>
                <UiText v-else level="support" tag="span" class="text-on-dark/70!">
                  无子任务时可手动填写进度
                </UiText>
              </div>

              <UiButton
                v-if="form.progressManualOverride && form.tasks.length > 0"
                attr-type="button"
                size="small"
                secondary
                :disabled="submitting"
                @click="handleRestoreAutoProgress"
              >
                恢复自动
              </UiButton>
            </div>
          </div>
        </UiFormItem>

        <UiFormItem label="计划任务" path="tasks">
          <PlanTaskEditor
            ref="taskEditorRef"
            :model-value="form.tasks"
            :disabled="submitting"
            :read-only-structure="isProjectPlan"
            @update:model-value="handleTasksChange"
            @interact="submitError = ''"
          />
        </UiFormItem>

        <UiFormItem v-if="!isProjectPlan || form.tags.length > 0" label="自定义标签" path="tags">
          <PlanTagEditor
            v-if="!isProjectPlan"
            ref="tagEditorRef"
            v-model="form.tags"
            :history-tags="historyTags"
            :disabled="submitting"
            @interact="submitError = ''"
          />
          <div
            v-else
            class="flex flex-wrap items-center gap-2 rounded-ui border border-on-dark/20 bg-on-dark/4 px-3 py-2"
          >
            <PlanTagBadge
              v-for="tag in form.tags"
              :key="tag.id"
              :label="tag.label"
              :color="tag.color"
              surface="dark"
            />
          </div>
        </UiFormItem>

        <UiFormItem label="内容描述 / 提示" path="note">
          <UiInput
            v-model="form.note"
            type="textarea"
            :maxlength="MAX_PLAN_NOTE_LENGTH"
            show-count
            :disabled="submitting || isProjectPlan"
            :autosize="{ minRows: 3, maxRows: 6 }"
            :placeholder="
              isProjectPlan
                ? '无补充说明'
                : '输入计划提示与背景说明，可点下方图标、拖拽或粘贴添加图片（可选，最多 2000 字）'
            "
            @update:model-value="submitError = ''"
            @paste="imageAttachmentsRef?.handlePaste($event)"
            @dragover="imageAttachmentsRef?.handleDragOver($event)"
            @dragleave="imageAttachmentsRef?.handleDragLeave($event)"
            @drop="imageAttachmentsRef?.handleDrop($event)"
          />
        </UiFormItem>

        <div v-if="!isProjectPlan" class="-mt-2 mb-4">
          <PlanImageAttachments
            ref="imageAttachmentsRef"
            v-model="form.images"
            :active="show"
            :disabled="submitting"
            @update:processing="imageProcessing = $event"
            @interact="submitError = ''"
          />
        </div>
      </UiForm>
    </div>

    <template #footer>
      <div class="editor-footer flex w-full justify-end gap-3" @click.stop>
        <UiButton attr-type="button" secondary :disabled="submitting" @click="handleCancel">
          取消
        </UiButton>
        <UiButton
          attr-type="button"
          type="primary"
          :loading="submitting"
          :disabled="imageProcessing"
          @click="handleSubmit"
        >
          {{ submitLabel }}
        </UiButton>
      </div>
    </template>
  </UiDrawer>
</template>
