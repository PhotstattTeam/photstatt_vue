<script setup lang="ts">
//计划图片附件容器：包裹描述输入框，支持本地选图、拖拽、粘贴压缩、外链添加与 UiImagePreview 大图预览
//二期接入对象存储后替换本地压缩上传调用，保留附图缩略图与预览交互。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { UiButton, UiImagePreview, UiInput, UiText, type ImagePreviewItem } from 'photstatt-ui'

import { MAX_PLAN_IMAGE_COUNT, type PlanImage } from '@/types/TodoConstant'
import {
  ACCEPTED_PLAN_IMAGE_ACCEPT,
  createPlanImageFromUrl,
  PlanImageError,
  processPlanImageFile,
} from '@/utils/plan'

const props = withDefaults(
  defineProps<{
    modelValue: readonly PlanImage[]
    active: boolean
    disabled?: boolean
    readonly?: boolean
  }>(),
  {
    disabled: false,
    readonly: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [images: PlanImage[]]
  'update:processing': [processing: boolean]
  interact: []
}>()

const fileInputRef = ref<HTMLInputElement | null>(null)
const processing = ref(false)
const dragging = ref(false)
const showImageUrlInput = ref(false)
const imageUrlDraft = ref('')
const imageFeedback = ref('')
const previewVisible = ref(false)
const previewIndex = ref(0)
let imageBatchSeq = 0
//递增批次号用于作废抽屉关闭或切换计划后仍在途的异步图片压缩任务

const isImageAtLimit = computed(() => props.modelValue.length >= MAX_PLAN_IMAGE_COUNT)
const previewItems = computed<ImagePreviewItem[]>(() =>
  props.modelValue.map((image) => ({
    src: image.src,
    alt: image.name,
    title: image.name,
  })),
)

function setProcessing(next: boolean): void {
  if (processing.value === next) return
  processing.value = next
  emit('update:processing', next)
}

function invalidatePendingBatch(): void {
  imageBatchSeq += 1
  setProcessing(false)
  dragging.value = false
}

function reset(): void {
  invalidatePendingBatch()
  showImageUrlInput.value = false
  imageUrlDraft.value = ''
  imageFeedback.value = ''
  previewVisible.value = false
  previewIndex.value = 0
  if (fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}

watch(isImageAtLimit, (atLimit) => {
  if (atLimit) {
    showImageUrlInput.value = false
  }
})

watch(
  () => props.active,
  (isActive) => {
    if (!isActive) {
      invalidatePendingBatch()
      previewVisible.value = false
    }
  },
)

onBeforeUnmount(() => {
  invalidatePendingBatch()
})

function triggerImageFileDialog(): void {
  if (props.readonly || props.disabled || processing.value || isImageAtLimit.value) return
  imageFeedback.value = ''
  fileInputRef.value?.click()
}

async function handleImageFiles(fileList: FileList | File[]): Promise<void> {
  if (props.readonly || props.disabled || processing.value) return
  const files = Array.from(fileList)
  if (files.length === 0) return

  imageFeedback.value = ''
  emit('interact')
  if (isImageAtLimit.value) {
    imageFeedback.value = `单条计划最多附带 ${MAX_PLAN_IMAGE_COUNT} 张图片`
    return
  }

  const batchSeq = ++imageBatchSeq
  setProcessing(true)
  const nextImages = [...props.modelValue]
  const existingSrcs = new Set(nextImages.map((item) => item.src))
  const errors: string[] = []
  let skippedOverflow = 0

  try {
    for (const file of files) {
      if (batchSeq !== imageBatchSeq || !props.active) return
      if (nextImages.length >= MAX_PLAN_IMAGE_COUNT) {
        skippedOverflow += 1
        continue
      }
      try {
        const processed = await processPlanImageFile(file)
        if (batchSeq !== imageBatchSeq || !props.active) return
        if (existingSrcs.has(processed.src)) {
          errors.push(`「${processed.name}」已添加，跳过重复图片`)
          continue
        }
        existingSrcs.add(processed.src)
        nextImages.push(processed)
      } catch (error: unknown) {
        if (batchSeq !== imageBatchSeq || !props.active) return
        const msg = error instanceof PlanImageError ? error.message : '图片处理失败，请重试'
        errors.push(`${file.name ? `「${file.name}」` : ''}${msg}`)
      }
    }

    if (batchSeq !== imageBatchSeq || !props.active) return
    if (nextImages.length !== props.modelValue.length) {
      emit('update:modelValue', nextImages)
    }
    if (skippedOverflow > 0) {
      errors.push(`单条计划最多附带 ${MAX_PLAN_IMAGE_COUNT} 张图片，已忽略多余的 ${skippedOverflow} 张`)
    }
    if (errors.length > 0) {
      imageFeedback.value = errors[0]!
    }
  } finally {
    if (batchSeq === imageBatchSeq) {
      setProcessing(false)
      if (fileInputRef.value) {
        fileInputRef.value.value = ''
      }
    }
  }
}

function handleFileInputChange(event: Event): void {
  const input = event.target as HTMLInputElement | null
  if (!input?.files) return
  void handleImageFiles(input.files)
}

function isFileDrag(event: DragEvent): boolean {
  const transfer = event.dataTransfer
  if (!transfer) return false
  const types = Array.from(transfer.types ?? [])
  return types.includes('Files') || (transfer.files?.length ?? 0) > 0
}

function handleImageDragOver(event: DragEvent): void {
  if (props.readonly || !isFileDrag(event)) return
  event.preventDefault()

  const transfer = event.dataTransfer
  if (props.disabled || processing.value) {
    if (transfer) transfer.dropEffect = 'none'
    dragging.value = false
    return
  }
  if (isImageAtLimit.value) {
    if (transfer) transfer.dropEffect = 'copy'
    dragging.value = false
    return
  }

  if (transfer) transfer.dropEffect = 'copy'
  dragging.value = true
}

function handleImageDragLeave(event: DragEvent): void {
  if (
    event.currentTarget instanceof Node &&
    event.relatedTarget instanceof Node &&
    event.currentTarget.contains(event.relatedTarget)
  ) {
    return
  }
  dragging.value = false
}

function handleImageDrop(event: DragEvent): void {
  if (props.readonly || !isFileDrag(event)) return
  event.preventDefault()
  dragging.value = false
  if (props.disabled || processing.value) return
  if (event.dataTransfer?.files?.length) {
    void handleImageFiles(event.dataTransfer.files)
  }
}

//剪贴板包含纯文本或事件来自外链输入框时保持默认粘贴，仅拦截纯图片粘贴
function handleDescriptionPaste(event: ClipboardEvent): void {
  if (props.readonly || props.disabled || processing.value) return
  if (event.target instanceof HTMLInputElement) return
  const plainText = event.clipboardData?.getData('text/plain') ?? ''
  if (plainText.trim().length > 0) return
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

function toggleImageUrlInput(): void {
  showImageUrlInput.value = !showImageUrlInput.value
  if (!showImageUrlInput.value) {
    imageFeedback.value = ''
  }
}

function handleAddImageUrl(): void {
  if (props.readonly || props.disabled || processing.value) return
  imageFeedback.value = ''
  emit('interact')

  if (isImageAtLimit.value) {
    imageFeedback.value = `单条计划最多附带 ${MAX_PLAN_IMAGE_COUNT} 张图片`
    return
  }

  try {
    const created = createPlanImageFromUrl(imageUrlDraft.value)
    if (props.modelValue.some((item) => item.src === created.src)) {
      imageFeedback.value = '该图片链接已添加'
      return
    }
    emit('update:modelValue', [...props.modelValue, created])
    imageUrlDraft.value = ''
    showImageUrlInput.value = false
  } catch (error: unknown) {
    imageFeedback.value = error instanceof PlanImageError ? error.message : '请输入合法的图片地址'
  }
}

//拦截中文输入法组合态回车，避免确认候选词时误添加图片链接
function handleImageUrlEnter(event: KeyboardEvent): void {
  if (event.isComposing) return
  event.preventDefault()
  handleAddImageUrl()
}

function openPreview(index: number): void {
  previewIndex.value = index
  previewVisible.value = true
}

function handleRemoveImage(id: string): void {
  if (props.readonly || props.disabled || processing.value) return
  imageFeedback.value = ''
  emit('interact')
  previewVisible.value = false
  emit(
    'update:modelValue',
    props.modelValue.filter((image) => image.id !== id),
  )
}

defineExpose({
  reset,
  handlePaste: handleDescriptionPaste,
  handleDragOver: handleImageDragOver,
  handleDragLeave: handleImageDragLeave,
  handleDrop: handleImageDrop,
})
</script>

<template>
  <div
    class="desc-editor flex w-full flex-col rounded-ui border transition-[border-color,background-color] duration-120"
    :class="!readonly && dragging ? 'border-accent bg-accent/12' : 'border-on-dark/20 bg-on-dark/4'"
    @dragover="handleImageDragOver"
    @dragleave="handleImageDragLeave"
    @drop="handleImageDrop"
    @paste="handleDescriptionPaste"
  >
    <slot />

    <input
      v-if="!readonly"
      ref="fileInputRef"
      type="file"
      class="hidden"
      :accept="ACCEPTED_PLAN_IMAGE_ACCEPT"
      multiple
      :disabled="disabled || processing || isImageAtLimit"
      aria-label="选择本地图片附件"
      @click.stop
      @cancel.stop
      @change="handleFileInputChange"
    />

    <div
      v-if="!readonly"
      class="flex items-center justify-between gap-2 bg-ink-solid/40 px-2 py-[0.35rem]"
      :class="{ 'border-t border-on-dark/14': Boolean($slots.default) }"
    >
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="inline-flex size-[1.9rem] cursor-pointer items-center justify-center rounded-ui border border-on-dark/22 bg-transparent p-0 text-on-dark transition-[border-color,background-color,color] duration-120 hover:not-disabled:border-accent hover:not-disabled:bg-accent/18 hover:not-disabled:text-on-dark focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-45"
          :disabled="disabled || processing || isImageAtLimit"
          aria-label="添加图片"
          :title="
            isImageAtLimit
              ? `已达图片上限（${MAX_PLAN_IMAGE_COUNT} 张）`
              : '添加图片（支持点击选择、拖拽或 Ctrl+V 粘贴）'
          "
          @click="triggerImageFileDialog"
        >
          <svg class="size-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect
              x="1.5"
              y="2.5"
              width="13"
              height="11"
              stroke="currentColor"
              stroke-width="1.4"
            />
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
          class="inline-flex size-[1.9rem] cursor-pointer items-center justify-center rounded-ui border p-0 transition-[border-color,background-color,color] duration-120 hover:not-disabled:border-accent hover:not-disabled:bg-accent/18 hover:not-disabled:text-on-dark focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-45"
          :class="
            showImageUrlInput
              ? 'border-accent bg-accent text-on-dark'
              : 'border-on-dark/22 bg-transparent text-on-dark'
          "
          :disabled="disabled || processing || isImageAtLimit"
          aria-label="粘贴图片链接"
          :aria-pressed="showImageUrlInput"
          title="粘贴图片链接"
          @click="toggleImageUrlInput"
        >
          <svg class="size-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M6.4 9.6L9.6 6.4M5.3 7.5L3.8 9A2.2 2.2 0 1 0 6.9 12.1L8.4 10.6M10.7 8.5L12.2 7A2.2 2.2 0 0 0 9.1 3.9L7.6 5.4"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="square"
            />
          </svg>
        </button>
      </div>

      <UiText level="meta" tag="span" class="text-on-dark/62!">
        <template v-if="processing">正在压缩图片...</template>
        <template v-else-if="dragging">松开以添加图片</template>
        <template v-else>图片 {{ modelValue.length }} / {{ MAX_PLAN_IMAGE_COUNT }}</template>
      </UiText>
    </div>

    <div
      v-if="!readonly && showImageUrlInput && !isImageAtLimit"
      class="flex items-center gap-2 border-t border-on-dark/12 p-2"
    >
      <div class="min-w-0 flex-auto">
        <UiInput
          v-model="imageUrlDraft"
          size="small"
          clearable
          :disabled="disabled || processing"
          placeholder="输入 https:// 开头的图片地址"
          :input-props="{ 'aria-label': '图片外链地址' }"
          @update:model-value="imageFeedback = ''"
          @keydown.enter="handleImageUrlEnter"
        />
      </div>
      <UiButton
        attr-type="button"
        size="small"
        secondary
        :disabled="disabled || processing || !imageUrlDraft.trim()"
        @click="handleAddImageUrl"
      >
        添加
      </UiButton>
    </div>

    <p
      v-if="imageFeedback"
      class="m-0 px-2 pt-2 text-[length:var(--ui-font-size-xs)] leading-[1.4] text-danger"
      role="alert"
    >
      {{ imageFeedback }}
    </p>

    <ul
      v-if="modelValue.length > 0"
      class="m-0 grid list-none grid-cols-4 gap-2 p-2 max-[480px]:grid-cols-2"
      :class="{ 'border-t border-on-dark/12': !readonly || Boolean($slots.default) }"
      aria-label="已添加图片附件"
    >
      <li
        v-for="(image, index) in modelValue"
        :key="image.id"
        class="relative flex min-w-0 flex-col gap-1"
      >
        <button
          type="button"
          class="block aspect-square w-full cursor-zoom-in overflow-hidden rounded-ui border border-on-dark/24 bg-on-dark/6 p-0 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          :aria-label="`预览图片：${image.name}`"
          @click="openPreview(index)"
        >
          <img
            class="image-editor__thumb block size-full object-cover"
            :src="image.src"
            :alt="image.name"
            loading="lazy"
          />
        </button>
        <button
          v-if="!readonly"
          type="button"
          class="absolute top-0 right-0 inline-flex size-[1.4rem] cursor-pointer items-center justify-center rounded-ui border border-on-dark/25 bg-ink-solid/86 p-0 text-[0.9rem] leading-none text-on-dark hover:not-disabled:border-danger hover:not-disabled:bg-danger focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="disabled || processing"
          :aria-label="`移除图片：${image.name}`"
          @click="handleRemoveImage(image.id)"
        >
          ×
        </button>
        <span class="truncate text-[0.6875rem] text-on-dark/72" :title="image.name">
          {{ image.name }}
        </span>
      </li>
    </ul>
  </div>

  <UiImagePreview
    v-model:show="previewVisible"
    v-model:current-index="previewIndex"
    :images="previewItems"
  />
</template>
