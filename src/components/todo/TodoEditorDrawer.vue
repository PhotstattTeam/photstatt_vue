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
import { useAuthStore } from '@/stores/auth'
import { useTodoStore } from '@/stores/todo'
import {
  MAX_PLAN_NOTE_LENGTH,
  MAX_PLAN_TITLE_LENGTH,
  PLAN_STATUS_LABELS,
  PLAN_STATUSES,
  UNGROUPED_PLAN_GROUP_ID,
  type AssignedProjectPlan,
  type PersonalPlan,
  type PersonalPlanInput,
  type PersonalWorkspacePlan,
  type PlanImage,
  type PlanMemberOption,
  type PlanStatus,
  type PlanTag,
  type PlanTask,
} from '@/types/TodoConstant'
import { countCodePoints, normalizeEmail } from '@/utils/account-rules'
import {
  applyManualProgress,
  calculateTaskProgress,
  clampPlanProgress,
  collectUniquePlanTags,
  isPlanStatus,
  normalizeNote,
  normalizePlanTaskInputs,
  normalizeTitle,
  resolvePlanProgress,
  restoreAutoProgress,
} from '@/utils/plan'
import { defaultPlanRange, floorToFiveMinutes, isValidPlanRange, ONE_HOUR_MS } from '@/utils/time'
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
    currentUserEmail?: string
    isSystemAdmin?: boolean
    memberOptions?: readonly PlanMemberOption[]
  }>(),
  {
    initialDraft: null,
    currentUserEmail: undefined,
    isSystemAdmin: undefined,
    memberOptions: () => [],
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
  'open-issue': [payload: { issueId: string; projectId: string; subProjectId: string }]
}>()

const authStore = useAuthStore()
const todoStore = useTodoStore()
const formRef = ref<FormInst | null>(null)
const tagEditorRef = ref<InstanceType<typeof PlanTagEditor> | null>(null)
const taskEditorRef = ref<InstanceType<typeof PlanTaskEditor> | null>(null)
const imageAttachmentsRef = ref<InstanceType<typeof PlanImageAttachments> | null>(null)
const submitting = ref(false)
const submitError = ref('')
const submitErrorRef = ref<HTMLElement | null>(null)
const progressNumberWrapRef = ref<HTMLElement | null>(null)
const imageProcessing = ref(false)
const popoverDismissing = ref(false)
const contentMounted = ref(false)
let popoverDismissTimer: number | null = null
let contentUnmountTimer: number | null = null
let popoverListenerAttached = false
let popoverPointerUpAttached = false
let isUnmounted = false
let submitSeq = 0
let syncSeq = 0
let syncingForm = false

function clearPopoverDismissTimer(): void {
  if (popoverDismissTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(popoverDismissTimer)
    popoverDismissTimer = null
  }
}

function clearContentUnmountTimer(): void {
  if (contentUnmountTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(contentUnmountTimer)
    contentUnmountTimer = null
  }
}

function detachPopoverPointerUpListener(): void {
  if (!popoverPointerUpAttached || typeof window === 'undefined') return
  window.removeEventListener('pointerup', handlePopoverDismissPointerUp, true)
  window.removeEventListener('pointercancel', handlePopoverDismissPointerUp, true)
  popoverPointerUpAttached = false
}

//抬起后保留 50ms 再复位标志，保证紧随 pointerup 派发的遮罩 click 仍仅收起弹层而不连关抽屉
function handlePopoverDismissPointerUp(): void {
  detachPopoverPointerUpListener()
  clearPopoverDismissTimer()
  popoverDismissTimer = window.setTimeout(() => {
    popoverDismissTimer = null
    popoverDismissing.value = false
  }, 50)
}

//捕获阶段检测点击打开中的原生 popover 外部区域（如日期选择器遮罩），本次点击仅收起弹层而不连关抽屉
function handleDocumentPointerDownCapture(event: PointerEvent): void {
  if (!props.show || typeof document === 'undefined') return
  let openPopover: Element | null = null
  try {
    openPopover = document.querySelector(':popover-open')
  } catch {
    return
  }
  if (!openPopover) return
  if (event.target instanceof Node && openPopover.contains(event.target)) return
  popoverDismissing.value = true
  clearPopoverDismissTimer()
  detachPopoverPointerUpListener()
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerup', handlePopoverDismissPointerUp, true)
    window.addEventListener('pointercancel', handlePopoverDismissPointerUp, true)
    popoverPointerUpAttached = true
    //500ms 最长兜底超时，防止用户拖出窗口未触发 pointerup 导致遮罩永久锁死
    popoverDismissTimer = window.setTimeout(() => {
      popoverDismissTimer = null
      detachPopoverPointerUpListener()
      popoverDismissing.value = false
    }, 500)
  }
}

function setPopoverCaptureListener(active: boolean): void {
  if (typeof document === 'undefined' || popoverListenerAttached === active) return
  if (active) {
    document.addEventListener('pointerdown', handleDocumentPointerDownCapture, true)
  } else {
    document.removeEventListener('pointerdown', handleDocumentPointerDownCapture, true)
    detachPopoverPointerUpListener()
    clearPopoverDismissTimer()
    popoverDismissing.value = false
  }
  popoverListenerAttached = active
}

function getProgressNumberInputEl(): HTMLInputElement | null {
  return progressNumberWrapRef.value?.querySelector('input.ui-input-number__input') ?? null
}

function syncProgressNumberInputA11y(): void {
  const input = getProgressNumberInputEl()
  if (input && input.getAttribute('aria-label') !== '计划进度百分比') {
    input.setAttribute('aria-label', '计划进度百分比')
  }
}

function syncProgressNumberInputDom(): void {
  const input = getProgressNumberInputEl()
  if (input) {
    input.value = String(form.progress)
  }
}

const statusOptions: UiSelectOption[] = PLAN_STATUSES.map((status) => ({
  label: PLAN_STATUS_LABELS[status],
  value: status,
}))

const groupOptions = computed<UiSelectOption[]>(() => {
  const base: UiSelectOption[] = [
    { label: '未分组', value: UNGROUPED_PLAN_GROUP_ID },
    ...todoStore.groups.map((group) => ({
      label: group.name,
      value: group.id,
    })),
  ]
  if (
    !todoStore.groupsLoaded &&
    form.groupId !== UNGROUPED_PLAN_GROUP_ID &&
    !todoStore.groupMap.has(form.groupId)
  ) {
    base.push({ label: '加载中…', value: form.groupId })
  }
  return base
})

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
const projectPlan = computed<AssignedProjectPlan | null>(() =>
  props.plan?.source === 'project' ? props.plan : null,
)
const isProjectPlan = computed(() => projectPlan.value !== null)
const effectiveUserEmail = computed(() =>
  normalizeEmail(props.currentUserEmail ?? authStore.currentEmail),
)
const effectiveIsAdmin = computed(() => props.isSystemAdmin ?? authStore.isAdmin)

//对齐 PRD 表 C：未显式标注 assigneeEmail 的个人视角项目计划默认视作本人负责
const isProjectPlanAssignee = computed(() => {
  if (!projectPlan.value) return false
  const rawAssignee = projectPlan.value.assigneeEmail
    ? normalizeEmail(projectPlan.value.assigneeEmail)
    : ''
  if (!rawAssignee) return true
  return Boolean(effectiveUserEmail.value) && rawAssignee === effectiveUserEmail.value
})
const canManageProjectPlan = computed(
  () => !isProjectPlan.value || effectiveIsAdmin.value || isProjectPlanAssignee.value,
)
const isTaskStructureReadOnly = computed(() => isProjectPlan.value && !canManageProjectPlan.value)
const restrictTaskStatusToOwn = computed(() => isProjectPlan.value && !canManageProjectPlan.value)
const hasEditableOwnTasks = computed(() => {
  if (!restrictTaskStatusToOwn.value) return true
  if (!effectiveUserEmail.value) return false
  return form.tasks.some(
    (task) => Boolean(task.assigneeEmail) && normalizeEmail(task.assigneeEmail!) === effectiveUserEmail.value,
  )
})

const projectPlanAssigneeText = computed(() => {
  const plan = projectPlan.value
  if (!plan) return ''
  const email = plan.assigneeEmail ? normalizeEmail(plan.assigneeEmail) : ''
  const name = plan.assigneeName?.trim() ?? ''
  if (name && email) return `${name} (${email})`
  if (email) return email
  if (name) return name
  return '当前账号'
})

//汇总任务负责人下拉候选人（合并外部传入成员、计划负责人、当前账号与已有任务负责人）
const resolvedMemberOptions = computed<PlanMemberOption[]>(() => {
  const byEmail = new Map<string, PlanMemberOption>()
  const register = (email?: string | null, displayName?: string | null): void => {
    const normalized = email ? normalizeEmail(email) : ''
    if (!normalized) return
    const existing = byEmail.get(normalized)
    const trimmedName = displayName?.trim() ?? ''
    if (!existing) {
      byEmail.set(normalized, {
        email: normalized,
        ...(trimmedName ? { displayName: trimmedName } : {}),
      })
    } else if (!existing.displayName && trimmedName) {
      byEmail.set(normalized, { email: normalized, displayName: trimmedName })
    }
  }

  for (const option of props.memberOptions) {
    register(option.email, option.displayName)
  }
  if (projectPlan.value) {
    register(projectPlan.value.assigneeEmail, projectPlan.value.assigneeName)
  }
  if (effectiveUserEmail.value) {
    register(
      effectiveUserEmail.value,
      effectiveUserEmail.value === authStore.currentEmail ? authStore.displayName : undefined,
    )
  }
  for (const task of form.tasks) {
    register(task.assigneeEmail)
  }
  return [...byEmail.values()]
})

const drawerEyebrow = computed(() => {
  if (isProjectPlan.value) return 'PROJECT PLAN'
  return isEditMode.value ? 'EDIT PLAN' : 'NEW PLAN'
})
const drawerTitle = computed(() => {
  if (isProjectPlan.value) return '项目计划详情'
  return isEditMode.value ? '编辑个人计划' : '新建个人计划'
})
const submitLabel = computed(() => {
  if (isProjectPlan.value) {
    return canManageProjectPlan.value ? '更新状态与进度' : '更新我的任务状态'
  }
  return isEditMode.value ? '保存修改' : '创建计划'
})
const submitDisabled = computed(
  () => imageProcessing.value || (isProjectPlan.value && !canManageProjectPlan.value && !hasEditableOwnTasks.value),
)
const historyTags = computed(() => collectUniquePlanTags(todoStore.plans))
const autoTaskProgress = computed(() => calculateTaskProgress(form.tasks))

function handleOpenSourceIssue(): void {
  const plan = projectPlan.value
  const issueId = plan?.issueId?.trim()
  if (!plan || !issueId) return
  emit('open-issue', {
    issueId,
    projectId: plan.projectId,
    subProjectId: plan.subProjectId,
  })
}

function resetFormFields(): void {
  form.title = ''
  form.note = ''
  form.startAt = null
  form.endAt = null
  form.status = 'not_started'
  form.groupId = UNGROUPED_PLAN_GROUP_ID
  form.progress = 0
  form.progressManualOverride = false
  form.tasks = []
  form.tags = []
  form.images = []
}

//打开抽屉或切换目标计划时同步表单、作废旧提交序号并重置子编辑器草稿
async function syncFormFromProps(): Promise<void> {
  const currentSyncSeq = ++syncSeq
  submitSeq += 1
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
    const rawGroupId = props.plan.source === 'personal' ? props.plan.groupId?.trim() ?? '' : ''
    const existingGroupId =
      rawGroupId && (!todoStore.groupsLoaded || todoStore.groupMap.has(rawGroupId))
        ? rawGroupId
        : UNGROUPED_PLAN_GROUP_ID
    form.groupId = existingGroupId
    //按 order 升序复制任务，防止乱序项目计划在提交重排时反转顺序
    form.tasks = [...(props.plan.tasks ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((task) => ({ ...task }))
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
    const hasDraftStart = typeof draft?.startAt === 'number' && Number.isFinite(draft.startAt)
    const hasDraftEnd = typeof draft?.endAt === 'number' && Number.isFinite(draft.endAt)
    let draftStart = hasDraftStart ? floorToFiveMinutes(draft!.startAt!) : range.startAt
    let draftEnd = hasDraftEnd ? floorToFiveMinutes(draft!.endAt!) : range.endAt
    if (hasDraftStart && !hasDraftEnd) {
      draftEnd = draftStart + ONE_HOUR_MS
    } else if (!hasDraftStart && hasDraftEnd) {
      draftStart = draftEnd - ONE_HOUR_MS
    }
    const validDraftRange = isValidPlanRange(draftStart, draftEnd)
    const rawDraftGroupId = draft?.groupId?.trim() ?? ''
    const draftGroupId =
      rawDraftGroupId && (!todoStore.groupsLoaded || todoStore.groupMap.has(rawDraftGroupId))
        ? rawDraftGroupId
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
  if (isUnmounted || currentSyncSeq !== syncSeq) return
  syncingForm = false
  syncProgressNumberInputA11y()
  formRef.value?.restoreValidation()
}

watch(
  [() => props.show, () => props.plan, () => props.initialDraft],
  ([visible]) => {
    setPopoverCaptureListener(visible)
    clearContentUnmountTimer()
    if (!visible) {
      submitSeq += 1
      syncSeq += 1
      submitting.value = false
      submitError.value = ''
      imageProcessing.value = false
      tagEditorRef.value?.reset()
      taskEditorRef.value?.reset()
      imageAttachmentsRef.value?.reset()
      if (contentMounted.value && typeof window !== 'undefined') {
        //等待 320ms 抽屉退场动画结束后卸载表单 DOM 并释放 Base64 大图内存
        contentUnmountTimer = window.setTimeout(() => {
          contentUnmountTimer = null
          if (!props.show) {
            resetFormFields()
            contentMounted.value = false
          }
        }, 320)
      }
      return
    }
    contentMounted.value = true
    void syncFormFromProps()
  },
  { immediate: true },
)

//计划组加载完成或跨标签页删组后，若当前选中组不存在则自动回退到“未分组”
watch([() => todoStore.groupMap, () => todoStore.groupsLoaded], ([map, loaded]) => {
  if (!props.show || isProjectPlan.value || !loaded) return
  if (form.groupId !== UNGROUPED_PLAN_GROUP_ID && !map.has(form.groupId)) {
    form.groupId = UNGROUPED_PLAN_GROUP_ID
  }
})

//保存报错出现时滚入视口，避免位于表单底部提交后报错条被顶出可视区
watch(submitError, async (msg) => {
  if (!msg) return
  await nextTick()
  if (isUnmounted || !submitErrorRef.value) return
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  submitErrorRef.value.scrollIntoView?.({
    behavior: reduced ? 'auto' : 'smooth',
    block: 'nearest',
  })
})

onBeforeUnmount(() => {
  isUnmounted = true
  submitSeq += 1
  syncSeq += 1
  clearContentUnmountTimer()
  setPopoverCaptureListener(false)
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
    if (form.tasks.length === 0 && !form.progressManualOverride) {
      form.progress = value === 'completed' ? 100 : 0
    }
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
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    syncProgressNumberInputDom()
    return
  }
  const clamped = clampPlanProgress(value, 0)
  //UiInputNumber 失焦会无条件重发当前值，未实际变动时不要误锁为“已手动覆盖”
  if (clamped === form.progress && !form.progressManualOverride) {
    return
  }
  const next = applyManualProgress(clamped)
  form.progress = next.progress
  form.progressManualOverride = next.progressManualOverride
}

function handleRestoreAutoProgress(): void {
  submitError.value = ''
  const next = restoreAutoProgress(form.tasks, form.status === 'completed' ? 100 : 0)
  form.progress = next.progress
  form.progressManualOverride = next.progressManualOverride
}

function handleTasksChange(nextTasks: PlanTask[]): void {
  submitError.value = ''
  form.tasks = nextTasks
  if (!form.progressManualOverride) {
    form.progress =
      nextTasks.length === 0
        ? form.status === 'completed'
          ? 100
          : 0
        : resolvePlanProgress(nextTasks, form.progress, false)
  }
}

function handleShowChange(nextShow: boolean): void {
  if (submitting.value && !nextShow) return
  emit('update:show', nextShow)
}

function handleCancel(): void {
  handleShowChange(false)
}

function normalizeAndValidateTasks(): PlanTask[] | null {
  if (form.tasks.some((task) => !normalizeTitle(task.title))) {
    submitError.value = '存在空的计划任务标题，请补全或删除该任务'
    return null
  }
  const { tasks, error } = normalizePlanTaskInputs(form.tasks)
  if (error) {
    submitError.value = error
    return null
  }
  return tasks
}

async function handleSubmit(): Promise<void> {
  if (submitting.value || imageProcessing.value) return
  submitError.value = ''

  if (isProjectPlan.value && props.plan) {
    if (!canManageProjectPlan.value && !hasEditableOwnTasks.value) return
    let nextTasks: PlanTask[]
    if (canManageProjectPlan.value) {
      const normalizedTasks = normalizeAndValidateTasks()
      if (!normalizedTasks) return
      nextTasks = normalizedTasks
    } else {
      nextTasks = form.tasks.map((task, index) => ({
        ...task,
        order: index,
      }))
    }
    emit('update-project-plan', {
      id: props.plan.id,
      status: canManageProjectPlan.value ? form.status : props.plan.status,
      progress: canManageProjectPlan.value
        ? clampPlanProgress(form.progress, 0)
        : clampPlanProgress(
            resolvePlanProgress(
              nextTasks,
              props.plan.progress,
              props.plan.progressManualOverride,
            ),
            0,
          ),
      progressManualOverride: canManageProjectPlan.value
        ? form.progressManualOverride
        : props.plan.progressManualOverride === true,
      tasks: nextTasks,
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

  const normalizedTasks = normalizeAndValidateTasks()
  if (!normalizedTasks) return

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
  const emailSnapshot = authStore.currentEmail
  submitting.value = true
  try {
    if (props.plan) {
      const updated = await todoStore.update(props.plan.id, input)
      if (
        isUnmounted ||
        seq !== submitSeq ||
        !props.show ||
        authStore.currentEmail !== emailSnapshot
      ) {
        return
      }
      emit('saved', updated, 'edit')
    } else {
      const created = await todoStore.create(input)
      if (
        isUnmounted ||
        seq !== submitSeq ||
        !props.show ||
        authStore.currentEmail !== emailSnapshot
      ) {
        return
      }
      emit('saved', created, 'create')
    }
    emit('update:show', false)
  } catch (error: unknown) {
    if (
      isUnmounted ||
      seq !== submitSeq ||
      !props.show ||
      authStore.currentEmail !== emailSnapshot
    ) {
      return
    }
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
    :close-on-mask-click="!submitting && !popoverDismissing"
    :show-close="!submitting"
    @update:show="handleShowChange"
  >
    <div v-if="contentMounted" class="flex flex-col gap-4" @click.stop>
      <UiAlert
        v-if="projectPlan"
        class="mb-1"
        type="info"
        title="项目计划只读边界"
        :description="
          canManageProjectPlan
            ? '项目计划的标题、起止时间与提示需由项目管理员调整；你可在此更新状态、进度与管理本计划任务。'
            : '你不是本计划负责人，当前仅可更新分配给自己的任务状态。'
        "
      />

      <dl
        v-if="projectPlan"
        class="project-plan-meta m-0 grid grid-cols-2 gap-x-4 gap-y-3 rounded-ui border border-on-dark/20 bg-on-dark/4 p-3 max-[520px]:grid-cols-1"
        aria-label="项目计划归属与来源信息"
      >
        <div class="flex min-w-0 flex-col gap-1">
          <dt class="ui-type-meta text-on-dark/70!">所属项目</dt>
          <dd class="ui-type-support m-0 flex flex-wrap items-center gap-2 break-words text-on-dark!">
            <span>{{ projectPlan.projectName || '未命名项目' }}</span>
            <UiTag v-if="projectPlan.projectArchived" size="small" type="warning">已归档</UiTag>
          </dd>
        </div>

        <div class="flex min-w-0 flex-col gap-1">
          <dt class="ui-type-meta text-on-dark/70!">所属子项目</dt>
          <dd class="ui-type-support m-0 break-words text-on-dark!">
            {{ projectPlan.subProjectName || '未指定子项目' }}
          </dd>
        </div>

        <div class="flex min-w-0 flex-col gap-1">
          <dt class="ui-type-meta text-on-dark/70!">计划负责人</dt>
          <dd class="ui-type-support m-0 break-words text-on-dark!">
            {{ projectPlanAssigneeText }}
          </dd>
        </div>

        <div class="flex min-w-0 flex-col gap-1">
          <dt class="ui-type-meta text-on-dark/70!">来源 Issue</dt>
          <dd class="ui-type-support m-0 break-words text-on-dark!">
            <button
              v-if="projectPlan.issueId?.trim()"
              type="button"
              class="project-issue-link cursor-pointer border-0 bg-transparent p-0 text-left text-accent underline underline-offset-2 transition-opacity duration-120 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              @click="handleOpenSourceIssue"
            >
              <template v-if="projectPlan.issueTitle?.trim()">
                {{ projectPlan.issueTitle.trim() }} (#{{ projectPlan.issueId.trim() }})
              </template>
              <template v-else>
                #{{ projectPlan.issueId.trim() }} · 查看来源 Issue
              </template>
            </button>
            <span v-else class="text-on-dark/70!">直接创建（未关联 Issue）</span>
          </dd>
        </div>
      </dl>

      <div v-if="submitError" ref="submitErrorRef" class="mb-1">
        <UiAlert
          type="error"
          title="无法保存计划"
          :description="submitError"
        />
      </div>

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
            :disabled="submitting || !canManageProjectPlan"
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

        <fieldset class="m-0 mb-5 flex w-full min-w-0 flex-col gap-2 border-0 p-0">
          <legend class="ui-type-label mb-2 block p-0 text-on-dark!">计划进度（0–100%）</legend>
          <div class="plan-progress-field flex w-full flex-col gap-2">
            <div class="flex flex-wrap items-center gap-3">
              <div class="min-w-[10rem] flex-1">
                <UiSlider
                  :value="form.progress"
                  :min="0"
                  :max="100"
                  :step="1"
                  :disabled="submitting || !canManageProjectPlan"
                  aria-label="计划进度滑块"
                  @update:value="handleManualProgressChange"
                />
              </div>
              <div ref="progressNumberWrapRef" class="w-[5.75rem] flex-none">
                <UiInputNumber
                  size="small"
                  :value="form.progress"
                  :min="0"
                  :max="100"
                  :step="5"
                  :precision="0"
                  :disabled="submitting || !canManageProjectPlan"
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
                v-if="form.progressManualOverride && canManageProjectPlan"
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
        </fieldset>

        <fieldset class="m-0 mb-5 flex w-full min-w-0 flex-col gap-2 border-0 p-0">
          <legend class="ui-type-label mb-2 block p-0 text-on-dark!">计划任务</legend>
          <PlanTaskEditor
            ref="taskEditorRef"
            :model-value="form.tasks"
            :disabled="submitting"
            :read-only-structure="isTaskStructureReadOnly"
            :show-assignee="isProjectPlan"
            :assignee-options="resolvedMemberOptions"
            :current-user-email="effectiveUserEmail"
            :restrict-status-to-own-tasks="restrictTaskStatusToOwn"
            @update:model-value="handleTasksChange"
            @interact="submitError = ''"
          />
        </fieldset>

        <fieldset
          v-if="!isProjectPlan || form.tags.length > 0"
          class="m-0 mb-5 flex w-full min-w-0 flex-col gap-2 border-0 p-0"
        >
          <legend class="ui-type-label mb-2 block p-0 text-on-dark!">自定义标签</legend>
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
        </fieldset>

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

        <div v-if="!isProjectPlan || form.images.length > 0" class="-mt-2 mb-4">
          <PlanImageAttachments
            ref="imageAttachmentsRef"
            v-model="form.images"
            :active="show"
            :disabled="submitting"
            :readonly="isProjectPlan"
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
          :disabled="submitDisabled"
          @click="handleSubmit"
        >
          {{ submitLabel }}
        </UiButton>
      </div>
    </template>
  </UiDrawer>
</template>
