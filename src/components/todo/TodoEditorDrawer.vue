<script setup lang="ts">
//个人 Todo 新建与编辑抽屉
//二期切后端仓储即可，本组件无需改动。

import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  UiAlert,
  UiButton,
  UiColorPicker,
  UiDrawer,
  UiForm,
  UiFormItem,
  UiInput,
  UiModal,
  UiSelect,
  UiText,
  type FormInst,
  type FormRules,
  type UiSelectOption,
} from 'photstatt-ui'
import { UiDateTimePicker } from 'photstatt-ui/date-picker'

import { PlanRepositoryError } from '@/repositories/plan-repository'
import { useTodoStore } from '@/stores/todo'
import {
  DEFAULT_PLAN_TAG_COLOR,
  MAX_PLAN_IMAGE_COUNT,
  MAX_PLAN_TAG_COUNT,
  MAX_PLAN_TAG_LABEL_LENGTH,
  PLAN_STATUS_LABELS,
  PLAN_STATUSES,
  PLAN_TAG_COLOR_SWATCHES,
  PRESET_PLAN_TAGS,
  type PersonalPlan,
  type PersonalPlanInput,
  type PlanImage,
  type PlanStatus,
  type PlanTag,
} from '@/types/TodoConstant'
import {
  ACCEPTED_PLAN_IMAGE_ACCEPT,
  collectUniquePlanTags,
  createPlanAssetId,
  createPlanImageFromUrl,
  isPlanStatus,
  normalizeHexColor,
  normalizeNote,
  normalizeTagLabel,
  normalizeTitle,
  PlanImageError,
  processPlanImageFile,
} from '@/utils/plan'
import { defaultPlanRange, floorToFiveMinutes, isValidPlanRange } from '@/utils/time'
import PlanTagBadge from './PlanTagBadge.vue'

//标题备注长度上限与时间步长常量
const MAX_TITLE_LENGTH = 200
const MAX_NOTE_LENGTH = 2000
const MINUTE_STEP = 5

//声明抽屉开关、目标计划与回调事件
const props = defineProps<{
  show: boolean
  plan: PersonalPlan | null
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  saved: [plan: PersonalPlan, mode: 'create' | 'edit']
}>()

//初始化 Store、表单引用与提交状态
const todoStore = useTodoStore()
const formRef = ref<FormInst | null>(null)
const submitting = ref(false)
const submitError = ref('')

//维护标签编辑区草稿与调色状态
const tagDraftLabel = ref('')
const tagDraftColor = ref(DEFAULT_PLAN_TAG_COLOR)
const editingTagId = ref<string | null>(null)
const tagFeedback = ref('')

//维护图片上传、外链输入与预览状态
const fileInputRef = ref<HTMLInputElement | null>(null)
const imageProcessing = ref(false)
const imageDragging = ref(false)
const showImageUrlInput = ref(false)
const imageUrlDraft = ref('')
const imageFeedback = ref('')
const previewIndex = ref<number | null>(null)
let imageBatchSeq = 0
//递增批次号用于作废抽屉关闭或切换计划后仍在途的异步图片压缩任务

//生成四态下拉选项
const statusOptions: UiSelectOption[] = PLAN_STATUSES.map((status) => ({
  label: PLAN_STATUS_LABELS[status],
  value: status,
}))

//定义表单响应式字段
const form = reactive<{
  title: string
  note: string
  startAt: number | null
  endAt: number | null
  status: PlanStatus
  tags: PlanTag[]
  images: PlanImage[]
}>({
  title: '',
  note: '',
  startAt: null,
  endAt: null,
  status: 'not_started',
  tags: [],
  images: [],
})

//按新建或编辑模式派生标题与按钮文案
const isEditMode = computed(() => props.plan !== null)
const drawerEyebrow = computed(() => (isEditMode.value ? 'EDIT PLAN' : 'NEW PLAN'))
const drawerTitle = computed(() => (isEditMode.value ? '编辑个人计划' : '新建个人计划'))
const submitLabel = computed(() => (isEditMode.value ? '保存修改' : '创建计划'))

//派生标签已选集合、上限与快捷选项
const selectedTagKeys = computed(
  () => new Set(form.tags.map((tag) => tag.label.trim().toLowerCase())),
)
const isTagAtLimit = computed(() => form.tags.length >= MAX_PLAN_TAG_COUNT)
const editingTag = computed(
  () => form.tags.find((tag) => tag.id === editingTagId.value) ?? null,
)
const quickTagOptions = computed(() => {
  const byKey = new Map<string, { label: string; color: string }>()
  for (const preset of PRESET_PLAN_TAGS) {
    byKey.set(preset.label.toLowerCase(), { label: preset.label, color: preset.color })
  }
  for (const historyTag of collectUniquePlanTags(todoStore.plans)) {
    const label = normalizeTagLabel(historyTag.label)
    if (!label) continue
    byKey.set(label.toLowerCase(), { label, color: normalizeHexColor(historyTag.color) })
  }
  return [...byKey.values()]
})
//合并四象限预设与账号历史标签，同名时保留用户最近使用的颜色

//派生图片列表、容量上限与预览目标
const attachedImages = computed(() => form.images)
const isImageAtLimit = computed(() => form.images.length >= MAX_PLAN_IMAGE_COUNT)
const previewImage = computed<PlanImage | null>(() =>
  previewIndex.value !== null ? (form.images[previewIndex.value] ?? null) : null,
)

//按实际字符数统计长度
function charLength(value: string): number {
  return [...value].length
}
//用展开运算符按码点计数，避免 emoji 等字符算错长度

//打开抽屉时按模式重置表单并清校验
async function syncFormFromProps(): Promise<void> {
  imageBatchSeq += 1
  imageProcessing.value = false
  imageDragging.value = false
  submitError.value = ''
  tagDraftLabel.value = ''
  tagDraftColor.value = DEFAULT_PLAN_TAG_COLOR
  editingTagId.value = null
  tagFeedback.value = ''
  showImageUrlInput.value = false
  imageUrlDraft.value = ''
  imageFeedback.value = ''
  previewIndex.value = null

  if (props.plan) {
    form.title = props.plan.title
    form.note = props.plan.note
    form.startAt = props.plan.startAt
    form.endAt = props.plan.endAt
    form.status = props.plan.status
    form.tags = (props.plan.tags ?? []).map((tag) => ({ ...tag }))
    form.images = (props.plan.images ?? []).map((image) => ({ ...image }))
  } else {
    const range = defaultPlanRange()
    form.title = ''
    form.note = ''
    form.startAt = range.startAt
    form.endAt = range.endAt
    form.status = 'not_started'
    form.tags = []
    form.images = []
  }

  await nextTick()
  formRef.value?.restoreValidation()
}

watch(
  [() => props.show, () => props.plan],
  ([visible]) => {
    if (!visible) {
      imageBatchSeq += 1
      imageProcessing.value = false
      imageDragging.value = false
      return
    }
    void syncFormFromProps()
  },
  { immediate: true },
)
//仅打开时同步表单避免关闭动画闪烁，关闭时立即作废在途压缩批次

//卸载前作废仍在途的异步图片压缩
onBeforeUnmount(() => {
  imageBatchSeq += 1
})

//定义表单各字段校验规则
const rules: FormRules = {
  title: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const normalized = typeof value === 'string' ? normalizeTitle(value) : ''
        const length = charLength(normalized)
        if (length < 1) return new Error('请输入计划标题')
        if (length > MAX_TITLE_LENGTH) {
          return new Error(`标题不能超过 ${MAX_TITLE_LENGTH} 个字符`)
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
        if (charLength(normalized) > MAX_NOTE_LENGTH) {
          return new Error(`内容描述不能超过 ${MAX_NOTE_LENGTH} 个字符`)
        }
        return true
      },
    },
  ],
}
//时间先后先按 5 分钟取整再比较，和仓储落盘口径一致

//开始时间变动时重验结束时间
watch(
  () => form.startAt,
  () => {
    if (!props.show || form.endAt === null) return
    void formRef.value?.validate(undefined, ['endAt']).catch(() => {})
  },
)
//防止用户改早开始时间后结束时间仍滞留红字报错

//将下拉返回值收窄为合法状态
function handleStatusChange(value: unknown): void {
  submitError.value = ''
  if (isPlanStatus(value)) {
    form.status = value
  }
}
//UiSelect 回调类型为 SelectValueOrArray，这里通过类型守卫安全赋值

//更新草稿色或实时改色选中标签
function handleTagColorUpdate(nextColor: string): void {
  const normalized = normalizeHexColor(nextColor, tagDraftColor.value)
  tagDraftColor.value = normalized
  tagFeedback.value = ''
  submitError.value = ''

  if (editingTagId.value) {
    form.tags = form.tags.map((tag) =>
      tag.id === editingTagId.value ? { ...tag, color: normalized } : tag,
    )
  }
}
//复用同一套色板与选色器，兼顾新建选色和已选标签实时调色

//切换指定已选标签的调色模式
function handleToggleEditTag(tag: PlanTag): void {
  if (submitting.value) return
  tagFeedback.value = ''
  if (editingTagId.value === tag.id) {
    editingTagId.value = null
    return
  }
  editingTagId.value = tag.id
  tagDraftColor.value = normalizeHexColor(tag.color)
}

//移除指定的自定义标签
function handleRemoveTag(tagId: string): void {
  if (submitting.value) return
  tagFeedback.value = ''
  submitError.value = ''
  if (editingTagId.value === tagId) {
    editingTagId.value = null
  }
  form.tags = form.tags.filter((tag) => tag.id !== tagId)
}

//校验并追加自定义输入标签
function handleAddCustomTag(): void {
  if (submitting.value) return
  tagFeedback.value = ''
  submitError.value = ''

  const normalized = normalizeTagLabel(tagDraftLabel.value)
  const length = charLength(normalized)
  if (length < 1) {
    tagFeedback.value = '请输入标签名称后再添加'
    return
  }
  if (length > MAX_PLAN_TAG_LABEL_LENGTH) {
    tagFeedback.value = `标签名称不能超过 ${MAX_PLAN_TAG_LABEL_LENGTH} 个字符`
    return
  }
  if (selectedTagKeys.value.has(normalized.toLowerCase())) {
    tagFeedback.value = `标签「${normalized}」已存在，点击上方标签可直接调整颜色`
    return
  }
  if (isTagAtLimit.value) {
    tagFeedback.value = `单条计划最多添加 ${MAX_PLAN_TAG_COUNT} 个标签`
    return
  }

  form.tags = [
    ...form.tags,
    {
      id: createPlanAssetId('tag'),
      label: normalized,
      color: normalizeHexColor(tagDraftColor.value),
    },
  ]
  editingTagId.value = null
  tagDraftLabel.value = ''
}

//点选切换快捷预设或历史标签
function handleToggleQuickTag(option: { label: string; color: string }): void {
  if (submitting.value) return
  tagFeedback.value = ''
  submitError.value = ''

  const key = option.label.trim().toLowerCase()
  const existing = form.tags.find((tag) => tag.label.trim().toLowerCase() === key)
  if (existing) {
    handleRemoveTag(existing.id)
    return
  }
  if (isTagAtLimit.value) {
    tagFeedback.value = `单条计划最多添加 ${MAX_PLAN_TAG_COUNT} 个标签`
    return
  }

  form.tags = [
    ...form.tags,
    {
      id: createPlanAssetId('tag'),
      label: option.label,
      color: normalizeHexColor(option.color),
    },
  ]
}

//触发隐藏本地文件选择弹窗
function triggerImageFileDialog(): void {
  if (submitting.value || imageProcessing.value || isImageAtLimit.value) return
  imageFeedback.value = ''
  fileInputRef.value?.click()
}

//批量压缩并追加本地图片附件
async function handleImageFiles(fileList: FileList | File[]): Promise<void> {
  if (submitting.value || imageProcessing.value) return
  const files = Array.from(fileList)
  if (files.length === 0) return

  imageFeedback.value = ''
  submitError.value = ''
  if (isImageAtLimit.value) {
    imageFeedback.value = `单条计划最多附带 ${MAX_PLAN_IMAGE_COUNT} 张图片`
    return
  }

  const batchSeq = ++imageBatchSeq
  imageProcessing.value = true
  const nextImages = [...form.images]
  const existingSrcs = new Set(nextImages.map((item) => item.src))
  const errors: string[] = []
  let skippedOverflow = 0

  try {
    for (const file of files) {
      if (batchSeq !== imageBatchSeq || !props.show) return
      if (nextImages.length >= MAX_PLAN_IMAGE_COUNT) {
        skippedOverflow += 1
        continue
      }
      try {
        const processed = await processPlanImageFile(file)
        if (batchSeq !== imageBatchSeq || !props.show) return
        if (existingSrcs.has(processed.src)) {
          errors.push(`「${processed.name}」已添加，跳过重复图片`)
          continue
        }
        existingSrcs.add(processed.src)
        nextImages.push(processed)
      } catch (error: unknown) {
        if (batchSeq !== imageBatchSeq || !props.show) return
        const msg = error instanceof PlanImageError ? error.message : '图片处理失败，请重试'
        errors.push(`${file.name ? `「${file.name}」` : ''}${msg}`)
      }
    }

    if (batchSeq !== imageBatchSeq || !props.show) return
    if (nextImages.length !== form.images.length) {
      form.images = nextImages
    }
    if (skippedOverflow > 0) {
      errors.push(`单条计划最多附带 ${MAX_PLAN_IMAGE_COUNT} 张图片，已忽略多余的 ${skippedOverflow} 张`)
    }
    if (errors.length > 0) {
      imageFeedback.value = errors[0]!
    }
  } finally {
    if (batchSeq === imageBatchSeq) {
      imageProcessing.value = false
      if (fileInputRef.value) {
        fileInputRef.value.value = ''
      }
    }
  }
}
//按批次号与抽屉可见态双重校验，防止关闭或切换计划后旧图片串入新表单

//处理文件选择与拖拽释放事件
function handleFileInputChange(event: Event): void {
  const input = event.target as HTMLInputElement | null
  if (!input?.files) return
  void handleImageFiles(input.files)
}

function handleImageDragOver(event: DragEvent): void {
  if (submitting.value || isImageAtLimit.value) return
  event.preventDefault()
  imageDragging.value = true
}

function handleImageDrop(event: DragEvent): void {
  event.preventDefault()
  imageDragging.value = false
  if (submitting.value || isImageAtLimit.value) return
  if (event.dataTransfer?.files?.length) {
    void handleImageFiles(event.dataTransfer.files)
  }
}

//支持在内容描述框中直接粘贴剪贴板图片
function handleDescriptionPaste(event: ClipboardEvent): void {
  if (submitting.value || imageProcessing.value || isImageAtLimit.value) return
  const items = event.clipboardData?.items
  if (!items?.length) return

  const imageFiles: File[] = []
  for (const item of Array.from(items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) imageFiles.push(file)
    }
  }
  if (imageFiles.length > 0) {
    event.preventDefault()
    void handleImageFiles(imageFiles)
  }
}
//剪贴板包含纯文本时保持默认粘贴，仅拦截并提取图片文件

//校验并添加外链图片附件
function handleAddImageUrl(): void {
  if (submitting.value || imageProcessing.value) return
  imageFeedback.value = ''
  submitError.value = ''

  if (isImageAtLimit.value) {
    imageFeedback.value = `单条计划最多附带 ${MAX_PLAN_IMAGE_COUNT} 张图片`
    return
  }

  try {
    const created = createPlanImageFromUrl(imageUrlDraft.value)
    if (form.images.some((item) => item.src === created.src)) {
      imageFeedback.value = '该图片链接已添加'
      return
    }
    form.images = [...form.images, created]
    imageUrlDraft.value = ''
    showImageUrlInput.value = false
  } catch (error: unknown) {
    imageFeedback.value = error instanceof PlanImageError ? error.message : '请输入合法的图片地址'
  }
}

//移除指定的图片附件
function handleRemoveImage(id: string): void {
  if (submitting.value || imageProcessing.value) return
  imageFeedback.value = ''
  submitError.value = ''
  form.images = form.images.filter((image) => image.id !== id)
  previewIndex.value = null
}

//处理抽屉显隐并拦截提交中关闭
function handleShowChange(nextShow: boolean): void {
  if (submitting.value && !nextShow) return
  emit('update:show', nextShow)
}

function handleCancel(): void {
  handleShowChange(false)
}

//校验并将用户输入规范化后提交保存
async function handleSubmit(): Promise<void> {
  if (submitting.value || imageProcessing.value) return
  submitError.value = ''

  try {
    await formRef.value?.validate()
  } catch {
    return
  }

  if (form.startAt === null || form.endAt === null) {
    submitError.value = '请选择完整的开始和结束时间'
    return
  }

  const input: PersonalPlanInput = {
    title: normalizeTitle(form.title),
    note: normalizeNote(form.note),
    startAt: floorToFiveMinutes(form.startAt),
    endAt: floorToFiveMinutes(form.endAt),
    status: form.status,
    tags: form.tags.map((tag) => ({ ...tag })),
    images: form.images.map((image) => ({ ...image })),
  }

  submitting.value = true
  try {
    if (props.plan) {
      const updated = await todoStore.update(props.plan.id, input)
      emit('saved', updated, 'edit')
    } else {
      const created = await todoStore.create(input)
      emit('saved', created, 'create')
    }
    emit('update:show', false)
  } catch (error: unknown) {
    submitError.value =
      error instanceof PlanRepositoryError ? error.message : '保存计划失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
//落盘成功才关抽屉，存储异常时保留输入并展示报错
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
    <div class="editor-body">
      <UiAlert
        v-if="submitError"
        class="editor-error"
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
            :maxlength="MAX_TITLE_LENGTH"
            clearable
            placeholder="请输入计划标题（1–200 字）"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiFormItem label="开始时间" path="startAt" required>
          <UiDateTimePicker
            v-model="form.startAt"
            :minute-step="MINUTE_STEP"
            clearable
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
            placeholder="请选择结束时间"
            trigger-label="结束时间"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiText level="support" tag="p" class="editor-hint">
          起止时间按 5 分钟刻度向下取整，且结束时间必须晚于开始时间。
        </UiText>

        <UiFormItem label="状态" path="status" required>
          <UiSelect
            :value="form.status"
            :options="statusOptions"
            placeholder="请选择计划状态"
            @update:value="handleStatusChange"
          />
        </UiFormItem>

        <UiFormItem label="自定义标签" path="tags">
          <div class="tag-editor">
            <div class="tag-editor__selected" aria-label="已选自定义标签">
              <template v-if="form.tags.length > 0">
                <PlanTagBadge
                  v-for="tag in form.tags"
                  :key="tag.id"
                  :label="tag.label"
                  :color="tag.color"
                  size="medium"
                  surface="dark"
                  clickable
                  closable
                  :active="editingTagId === tag.id"
                  :disabled="submitting"
                  :title="editingTagId === tag.id ? '点击结束改色' : '点击调整此标签颜色'"
                  @click="handleToggleEditTag(tag)"
                  @close="handleRemoveTag(tag.id)"
                />
              </template>
              <UiText v-else level="support" tag="span" class="editor-muted">
                暂未添加标签，可点选下方快捷标签或自定义输入（最多 {{ MAX_PLAN_TAG_COUNT }} 个）
              </UiText>
            </div>

            <div v-if="editingTag" class="tag-editor__editing-banner">
              <UiText level="support" tag="span" class="tag-editor__editing-copy">
                正在调整「{{ editingTag.label }}」的颜色，在下方选色即可实时生效
              </UiText>
              <button
                type="button"
                class="tag-editor__done-btn"
                :disabled="submitting"
                @click="editingTagId = null"
              >
                完成
              </button>
            </div>

            <div class="editor-inline-row">
              <div class="editor-inline-grow">
                <UiInput
                  v-model="tagDraftLabel"
                  size="small"
                  clearable
                  :maxlength="MAX_PLAN_TAG_LABEL_LENGTH"
                  :disabled="submitting || isTagAtLimit"
                  placeholder="自定义标签，如：紧急但不重要"
                  :input-props="{ 'aria-label': '自定义标签名称' }"
                  @update:model-value="tagFeedback = ''"
                  @keydown.enter.prevent="handleAddCustomTag"
                />
              </div>
              <UiButton
                attr-type="button"
                size="small"
                secondary
                :disabled="submitting || isTagAtLimit || !tagDraftLabel.trim()"
                @click="handleAddCustomTag"
              >
                添加标签
              </UiButton>
            </div>

            <div class="tag-editor__color-row">
              <UiColorPicker
                :model-value="tagDraftColor"
                :swatches="[...PLAN_TAG_COLOR_SWATCHES]"
                show-hex
                size="small"
                :disabled="submitting"
                aria-label="自定义标签颜色"
                @update:model-value="handleTagColorUpdate"
              />
            </div>

            <div v-if="tagDraftLabel.trim()" class="tag-editor__preview">
              <UiText level="meta" tag="span" class="editor-muted">效果预览</UiText>
              <PlanTagBadge :label="tagDraftLabel.trim()" :color="tagDraftColor" surface="dark" />
            </div>

            <p v-if="tagFeedback" class="editor-feedback" role="alert">{{ tagFeedback }}</p>

            <div class="tag-editor__quick">
              <div class="editor-space-between">
                <UiText level="meta" tag="span" class="editor-muted">快捷标签 / 历史复用</UiText>
                <UiText level="meta" tag="span" class="editor-muted">
                  {{ form.tags.length }} / {{ MAX_PLAN_TAG_COUNT }}
                </UiText>
              </div>
              <div class="tag-editor__quick-list">
                <PlanTagBadge
                  v-for="option in quickTagOptions"
                  :key="option.label"
                  :label="option.label"
                  :color="option.color"
                  surface="dark"
                  clickable
                  :active="selectedTagKeys.has(option.label.toLowerCase())"
                  :disabled="submitting"
                  @click="handleToggleQuickTag(option)"
                />
              </div>
            </div>
          </div>
        </UiFormItem>

        <UiFormItem label="内容描述" path="note">
          <div
            class="desc-editor"
            :class="{ 'desc-editor--dragging': imageDragging }"
            @dragover="handleImageDragOver"
            @dragleave="imageDragging = false"
            @drop="handleImageDrop"
            @paste="handleDescriptionPaste"
          >
            <UiInput
              v-model="form.note"
              type="textarea"
              :maxlength="MAX_NOTE_LENGTH"
              show-count
              :autosize="{ minRows: 3, maxRows: 6 }"
              placeholder="输入计划内容描述，可点下方图标、拖拽或粘贴添加图片（可选，最多 2000 字）"
              @update:model-value="submitError = ''"
            />

            <input
              ref="fileInputRef"
              type="file"
              class="desc-editor__file-input"
              :accept="ACCEPTED_PLAN_IMAGE_ACCEPT"
              multiple
              :disabled="submitting || imageProcessing || isImageAtLimit"
              aria-label="选择本地图片附件"
              @change="handleFileInputChange"
            />

            <div class="desc-editor__bar">
              <div class="desc-editor__tools">
                <button
                  type="button"
                  class="desc-editor__icon-btn"
                  :disabled="submitting || imageProcessing || isImageAtLimit"
                  aria-label="添加图片"
                  :title="
                    isImageAtLimit
                      ? `已达图片上限（${MAX_PLAN_IMAGE_COUNT} 张）`
                      : '添加图片（支持点击选择、拖拽或 Ctrl+V 粘贴）'
                  "
                  @click="triggerImageFileDialog"
                >
                  <svg
                    class="desc-editor__svg"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect x="1.5" y="2.5" width="13" height="11" stroke="currentColor" stroke-width="1.4" />
                    <circle cx="5.25" cy="6" r="1.15" fill="currentColor" />
                    <path
                      d="M2.2 11.8L5.8 8.3L8.4 10.6L10.7 8.1L13.8 11.8"
                      stroke="currentColor"
                      stroke-width="1.4"
                      stroke-linejoin="miter"
                    />
                  </svg>
                </button>

                <button
                  type="button"
                  class="desc-editor__icon-btn"
                  :class="{ 'desc-editor__icon-btn--active': showImageUrlInput }"
                  :disabled="submitting || imageProcessing || isImageAtLimit"
                  aria-label="粘贴图片链接"
                  :aria-pressed="showImageUrlInput"
                  title="粘贴图片链接"
                  @click="showImageUrlInput = !showImageUrlInput"
                >
                  <svg
                    class="desc-editor__svg"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M6.4 9.6L9.6 6.4M5.3 7.5L3.8 9A2.2 2.2 0 1 0 6.9 12.1L8.4 10.6M10.7 8.5L12.2 7A2.2 2.2 0 0 0 9.1 3.9L7.6 5.4"
                      stroke="currentColor"
                      stroke-width="1.4"
                      stroke-linecap="square"
                    />
                  </svg>
                </button>
              </div>

              <UiText level="meta" tag="span" class="desc-editor__status">
                <template v-if="imageProcessing">正在压缩图片...</template>
                <template v-else-if="imageDragging">松开以添加图片</template>
                <template v-else>图片 {{ form.images.length }} / {{ MAX_PLAN_IMAGE_COUNT }}</template>
              </UiText>
            </div>

            <div v-if="showImageUrlInput && !isImageAtLimit" class="desc-editor__url-row">
              <div class="editor-inline-grow">
                <UiInput
                  v-model="imageUrlDraft"
                  size="small"
                  clearable
                  :disabled="submitting || imageProcessing"
                  placeholder="输入 https:// 开头的图片地址"
                  :input-props="{ 'aria-label': '图片外链地址' }"
                  @update:model-value="imageFeedback = ''"
                  @keydown.enter.prevent="handleAddImageUrl"
                />
              </div>
              <UiButton
                attr-type="button"
                size="small"
                secondary
                :disabled="submitting || imageProcessing || !imageUrlDraft.trim()"
                @click="handleAddImageUrl"
              >
                添加
              </UiButton>
            </div>

            <p v-if="imageFeedback" class="editor-feedback" role="alert">{{ imageFeedback }}</p>

            <ul
              v-if="attachedImages.length > 0"
              class="image-editor__grid"
              aria-label="已添加图片附件"
            >
              <li
                v-for="(image, index) in attachedImages"
                :key="image.id"
                class="image-editor__item"
              >
                <button
                  type="button"
                  class="image-editor__thumb-btn"
                  :aria-label="`预览图片：${image.name}`"
                  @click="previewIndex = index"
                >
                  <img
                    class="image-editor__thumb"
                    :src="image.src"
                    :alt="image.name"
                    loading="lazy"
                  />
                </button>
                <button
                  type="button"
                  class="image-editor__remove"
                  :disabled="submitting || imageProcessing"
                  :aria-label="`移除图片：${image.name}`"
                  @click="handleRemoveImage(image.id)"
                >
                  ×
                </button>
                <span class="image-editor__name" :title="image.name">{{ image.name }}</span>
              </li>
            </ul>
          </div>
        </UiFormItem>
      </UiForm>
    </div>

    <template #footer>
      <div class="editor-footer">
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

  <UiModal
    :show="previewImage !== null"
    eyebrow="IMAGE PREVIEW"
    :title="previewImage?.name ?? '图片预览'"
    width="min(46rem, 96vw)"
    @update:show="(v) => !v && (previewIndex = null)"
  >
    <div v-if="previewImage" class="editor-preview-stage">
      <img class="editor-preview-stage__img" :src="previewImage.src" :alt="previewImage.name" />
    </div>
    <template #footer>
      <div class="editor-footer">
        <UiButton attr-type="button" type="primary" @click="previewIndex = null">关闭</UiButton>
      </div>
    </template>
  </UiModal>
</template>

<style scoped>
.editor-body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-4);
}

.editor-error {
  margin-bottom: var(--ui-space-1);
}

.editor-hint {
  margin: 0 0 var(--ui-space-4);
  color: color-mix(in srgb, var(--ui-color-text-on-dark) 72%, transparent);
}

.editor-muted {
  color: color-mix(in srgb, var(--ui-color-text-on-dark) 64%, transparent);
}

.editor-inline-row {
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
}

.editor-inline-grow {
  flex: 1 1 auto;
  min-width: 0;
}

.editor-space-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-2);
}

.editor-feedback {
  margin: 0;
  color: var(--ui-color-danger);
  font-size: var(--ui-font-size-xs);
  line-height: 1.4;
}

.tag-editor,
.desc-editor {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  width: 100%;
}

.tag-editor__selected {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
  min-height: 2.5rem;
  padding: var(--ui-space-2) var(--ui-space-3);
  border: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 20%, transparent);
  border-radius: var(--ui-radius, 0);
  background: color-mix(in srgb, var(--ui-color-text-on-dark) 4%, transparent);
}

.tag-editor__editing-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-2);
  padding: var(--ui-space-2) var(--ui-space-3);
  border: var(--ui-border-width) solid color-mix(in srgb, var(--ui-color-accent) 45%, transparent);
  border-left: 3px solid var(--ui-color-accent);
  border-radius: var(--ui-radius, 0);
  background: color-mix(in srgb, var(--ui-color-accent) 14%, transparent);
}

.tag-editor__editing-copy {
  color: var(--ui-color-text-on-dark);
}

.tag-editor__done-btn {
  flex: none;
  padding: 0.2rem 0.6rem;
  border: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 30%, transparent);
  border-radius: var(--ui-radius, 0);
  background: transparent;
  color: var(--ui-color-text-on-dark);
  font-family: var(--ui-font-mono);
  font-size: var(--ui-font-size-xs);
  font-weight: 700;
  letter-spacing: var(--ui-letter-spacing-wide);
  cursor: pointer;
}

.tag-editor__done-btn:hover:not(:disabled) {
  border-color: var(--ui-color-accent);
  background: color-mix(in srgb, var(--ui-color-accent) 18%, transparent);
}

.tag-editor__color-row {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
}

.tag-editor__color-row :deep(.ui-color-picker__swatch) {
  border-color: color-mix(in srgb, var(--ui-color-text-on-dark) 32%, transparent);
}

.tag-editor__color-row :deep(.ui-color-picker__swatch.is-active) {
  outline-color: var(--ui-color-text-on-dark);
}

.tag-editor__preview {
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
}

.tag-editor__quick {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  margin-top: var(--ui-space-1);
}

.tag-editor__quick-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ui-space-2);
}

.desc-editor {
  gap: 0;
  border: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 20%, transparent);
  border-radius: var(--ui-radius, 0);
  background: color-mix(in srgb, var(--ui-color-text-on-dark) 4%, transparent);
  transition:
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.desc-editor--dragging {
  border-color: var(--ui-color-accent);
  background: color-mix(in srgb, var(--ui-color-accent) 12%, transparent);
}

.desc-editor__file-input {
  display: none;
}

.desc-editor__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-2);
  padding: 0.35rem var(--ui-space-2);
  border-top: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 14%, transparent);
  background: color-mix(in srgb, var(--ui-color-ink) 40%, transparent);
}

.desc-editor__tools {
  display: flex;
  align-items: center;
  gap: var(--ui-space-1);
}

.desc-editor__icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  border: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 22%, transparent);
  border-radius: var(--ui-radius, 0);
  background: transparent;
  color: var(--ui-color-text-on-dark);
  cursor: pointer;
  transition:
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard),
    color var(--ui-motion-fast) var(--ui-ease-standard);
}

.desc-editor__icon-btn:hover:not(:disabled) {
  border-color: var(--ui-color-accent);
  background: color-mix(in srgb, var(--ui-color-accent) 18%, transparent);
  color: var(--ui-color-text-on-dark);
}

.desc-editor__icon-btn:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: 1px;
}

.desc-editor__icon-btn--active {
  border-color: var(--ui-color-accent);
  background: var(--ui-color-accent);
  color: #f3f4ef;
}

.desc-editor__icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.desc-editor__svg {
  width: 1rem;
  height: 1rem;
}

.desc-editor__status {
  color: color-mix(in srgb, var(--ui-color-text-on-dark) 62%, transparent);
}

.desc-editor__url-row {
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
  padding: var(--ui-space-2);
  border-top: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 12%, transparent);
}

.desc-editor .editor-feedback {
  padding: var(--ui-space-2) var(--ui-space-2) 0;
}

.image-editor__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-space-2);
  margin: 0;
  padding: var(--ui-space-2);
  border-top: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 12%, transparent);
  list-style: none;
}

.image-editor__item {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.image-editor__thumb-btn {
  display: block;
  width: 100%;
  aspect-ratio: 1 / 1;
  padding: 0;
  overflow: hidden;
  border: var(--ui-border-width) solid
    color-mix(in srgb, var(--ui-color-text-on-dark) 24%, transparent);
  border-radius: var(--ui-radius, 0);
  background: color-mix(in srgb, var(--ui-color-text-on-dark) 6%, transparent);
  cursor: zoom-in;
}

.image-editor__thumb-btn:hover {
  border-color: var(--ui-color-accent);
}

.image-editor__thumb {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.image-editor__remove {
  position: absolute;
  top: 0;
  right: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.4rem;
  height: 1.4rem;
  padding: 0;
  border: var(--ui-border-width) solid #f3f4ef40;
  border-radius: var(--ui-radius, 0);
  background: rgba(17, 19, 21, 0.86);
  color: #f3f4ef;
  font-size: 0.9rem;
  line-height: 1;
  cursor: pointer;
}

.image-editor__remove:hover:not(:disabled) {
  border-color: var(--ui-color-danger);
  background: var(--ui-color-danger);
}

.image-editor__remove:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.image-editor__name {
  overflow: hidden;
  color: color-mix(in srgb, var(--ui-color-text-on-dark) 72%, transparent);
  font-size: 0.6875rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.editor-preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 12rem;
  max-height: 66vh;
  padding: var(--ui-space-2);
  background: color-mix(in srgb, var(--ui-color-ink) 72%, #000);
}

.editor-preview-stage__img {
  display: block;
  max-width: 100%;
  max-height: 62vh;
  object-fit: contain;
}

.editor-footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--ui-space-3);
  width: 100%;
}

@media (max-width: 480px) {
  .image-editor__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
