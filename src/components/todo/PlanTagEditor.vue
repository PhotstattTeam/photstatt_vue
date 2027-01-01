<script setup lang="ts">
//计划自定义彩色标签编辑器：已选标签管理、调色、自定义输入与快捷/历史复用
//二期接入服务端标签字典时仅替换历史标签来源，保留色板与编辑交互。

import { computed, ref } from 'vue'
import { UiButton, UiColorPicker, UiInput, UiText } from 'photstatt-ui'

import {
  DEFAULT_PLAN_TAG_COLOR,
  MAX_PLAN_TAG_COUNT,
  MAX_PLAN_TAG_LABEL_LENGTH,
  PLAN_TAG_COLOR_SWATCHES,
  PRESET_PLAN_TAGS,
  type PlanTag,
} from '@/types/TodoConstant'
import { countCodePoints } from '@/utils/account-rules'
import {
  createPlanAssetId,
  normalizeHexColor,
  normalizeTagLabel,
  tagKey,
} from '@/utils/plan'
import PlanTagBadge from './PlanTagBadge.vue'

const props = withDefaults(
  defineProps<{
    modelValue: readonly PlanTag[]
    historyTags?: readonly PlanTag[]
    disabled?: boolean
  }>(),
  {
    historyTags: () => [],
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [tags: PlanTag[]]
  interact: []
}>()

const tagDraftLabel = ref('')
const tagDraftColor = ref(DEFAULT_PLAN_TAG_COLOR)
const editingTagId = ref<string | null>(null)
const tagFeedback = ref('')

const selectedTagKeys = computed(() => new Set(props.modelValue.map((tag) => tagKey(tag.label))))
const isTagAtLimit = computed(() => props.modelValue.length >= MAX_PLAN_TAG_COUNT)
const editingTag = computed(
  () => props.modelValue.find((tag) => tag.id === editingTagId.value) ?? null,
)

//合并四象限预设与账号历史标签，同名时保留用户最近使用的颜色
const quickTagOptions = computed(() => {
  const byKey = new Map<string, { label: string; color: string }>()
  for (const preset of PRESET_PLAN_TAGS) {
    byKey.set(tagKey(preset.label), { label: preset.label, color: preset.color })
  }
  for (const historyTag of props.historyTags) {
    const label = normalizeTagLabel(historyTag.label)
    if (!label) continue
    byKey.set(tagKey(label), { label, color: normalizeHexColor(historyTag.color) })
  }
  return [...byKey.values()]
})

function reset(): void {
  tagDraftLabel.value = ''
  tagDraftColor.value = DEFAULT_PLAN_TAG_COLOR
  editingTagId.value = null
  tagFeedback.value = ''
}

function handleTagDraftUpdate(value: string): void {
  tagFeedback.value = ''
  if (value.trim() && editingTagId.value !== null) {
    editingTagId.value = null
  }
}

function handleTagColorUpdate(nextColor: string): void {
  if (props.disabled) return
  const normalized = normalizeHexColor(nextColor, tagDraftColor.value)
  tagDraftColor.value = normalized
  tagFeedback.value = ''
  emit('interact')

  if (editingTag.value) {
    const targetId = editingTag.value.id
    emit(
      'update:modelValue',
      props.modelValue.map((tag) =>
        tag.id === targetId ? { ...tag, color: normalized } : { ...tag },
      ),
    )
  }
}

function handleToggleEditTag(tag: PlanTag): void {
  if (props.disabled) return
  tagFeedback.value = ''
  if (editingTagId.value === tag.id) {
    editingTagId.value = null
    return
  }
  editingTagId.value = tag.id
  tagDraftColor.value = normalizeHexColor(tag.color)
}

function handleRemoveTag(tagId: string): void {
  if (props.disabled) return
  tagFeedback.value = ''
  emit('interact')
  if (editingTagId.value === tagId) {
    editingTagId.value = null
  }
  emit(
    'update:modelValue',
    props.modelValue.filter((tag) => tag.id !== tagId),
  )
}

function handleAddCustomTag(): void {
  if (props.disabled) return
  tagFeedback.value = ''
  emit('interact')

  const normalized = normalizeTagLabel(tagDraftLabel.value)
  const length = countCodePoints(normalized)
  if (length < 1) {
    tagFeedback.value = '请输入标签名称后再添加'
    return
  }
  if (length > MAX_PLAN_TAG_LABEL_LENGTH) {
    tagFeedback.value = `标签名称不能超过 ${MAX_PLAN_TAG_LABEL_LENGTH} 个字符`
    return
  }
  if (selectedTagKeys.value.has(tagKey(normalized))) {
    tagFeedback.value = `标签「${normalized}」已存在，点击上方标签可直接调整颜色`
    return
  }
  if (isTagAtLimit.value) {
    tagFeedback.value = `单条计划最多添加 ${MAX_PLAN_TAG_COUNT} 个标签`
    return
  }

  emit('update:modelValue', [
    ...props.modelValue,
    {
      id: createPlanAssetId('tag'),
      label: normalized,
      color: normalizeHexColor(tagDraftColor.value),
    },
  ])
  editingTagId.value = null
  tagDraftLabel.value = ''
}

//拦截中文输入法组合态回车，避免确认候选词时误添加标签
function handleTagDraftEnter(event: KeyboardEvent): void {
  if (event.isComposing) return
  event.preventDefault()
  handleAddCustomTag()
}

function handleToggleQuickTag(option: { label: string; color: string }): void {
  if (props.disabled) return
  tagFeedback.value = ''
  emit('interact')

  const key = tagKey(option.label)
  const existing = props.modelValue.find((tag) => tagKey(tag.label) === key)
  if (existing) {
    handleRemoveTag(existing.id)
    return
  }
  if (isTagAtLimit.value) {
    tagFeedback.value = `单条计划最多添加 ${MAX_PLAN_TAG_COUNT} 个标签`
    return
  }

  emit('update:modelValue', [
    ...props.modelValue,
    {
      id: createPlanAssetId('tag'),
      label: option.label,
      color: normalizeHexColor(option.color),
    },
  ])
}

defineExpose({
  reset,
})
</script>

<template>
  <div class="flex w-full flex-col gap-2">
    <div
      class="tag-editor__selected flex min-h-10 flex-wrap items-center gap-2 rounded-ui border border-on-dark/20 bg-on-dark/4 px-3 py-2"
      aria-label="已选自定义标签"
    >
      <template v-if="modelValue.length > 0">
        <PlanTagBadge
          v-for="tag in modelValue"
          :key="tag.id"
          :label="tag.label"
          :color="tag.color"
          size="medium"
          surface="dark"
          clickable
          closable
          :active="editingTagId === tag.id"
          :disabled="disabled"
          :title="editingTagId === tag.id ? '点击结束改色' : '点击调整此标签颜色'"
          @click="handleToggleEditTag(tag)"
          @close="handleRemoveTag(tag.id)"
        />
      </template>
      <UiText v-else level="support" tag="span" class="text-on-dark/64!">
        暂未添加标签，可点选下方快捷标签或自定义输入（最多 {{ MAX_PLAN_TAG_COUNT }} 个）
      </UiText>
    </div>

    <div
      v-if="editingTag"
      class="flex items-center justify-between gap-2 rounded-ui border border-accent/45 border-l-[3px] border-l-accent bg-accent/14 px-3 py-2"
    >
      <UiText level="support" tag="span" class="text-on-dark!">
        正在调整「{{ editingTag.label }}」的颜色，在下方选色即可实时生效
      </UiText>
      <UiButton
        attr-type="button"
        size="small"
        secondary
        :disabled="disabled"
        @click="editingTagId = null"
      >
        完成
      </UiButton>
    </div>

    <div class="flex items-center gap-2">
      <div class="min-w-0 flex-auto">
        <UiInput
          v-model="tagDraftLabel"
          size="small"
          clearable
          :maxlength="MAX_PLAN_TAG_LABEL_LENGTH"
          :disabled="disabled || isTagAtLimit"
          placeholder="自定义标签，如：紧急但不重要"
          :input-props="{ 'aria-label': '自定义标签名称' }"
          @update:model-value="handleTagDraftUpdate"
          @keydown.enter="handleTagDraftEnter"
        />
      </div>
      <UiButton
        attr-type="button"
        size="small"
        secondary
        :disabled="disabled || isTagAtLimit || !tagDraftLabel.trim()"
        @click="handleAddCustomTag"
      >
        添加标签
      </UiButton>
    </div>

    <div class="tag-editor__color-row flex flex-col gap-2">
      <UiColorPicker
        :model-value="tagDraftColor"
        :swatches="[...PLAN_TAG_COLOR_SWATCHES]"
        show-hex
        size="small"
        :disabled="disabled || (isTagAtLimit && !editingTag)"
        aria-label="自定义标签颜色"
        @update:model-value="handleTagColorUpdate"
      />
    </div>

    <div v-if="tagDraftLabel.trim()" class="flex items-center gap-2">
      <UiText level="meta" tag="span" class="text-on-dark/64!">效果预览</UiText>
      <PlanTagBadge :label="tagDraftLabel.trim()" :color="tagDraftColor" surface="dark" />
    </div>

    <p
      v-if="tagFeedback"
      class="m-0 text-[length:var(--ui-font-size-xs)] leading-[1.4] text-danger"
      role="alert"
    >
      {{ tagFeedback }}
    </p>

    <div class="mt-1 flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2">
        <UiText level="meta" tag="span" class="text-on-dark/64!">快捷标签 / 历史复用</UiText>
        <UiText level="meta" tag="span" class="text-on-dark/64!">
          {{ modelValue.length }} / {{ MAX_PLAN_TAG_COUNT }}
        </UiText>
      </div>
      <div class="tag-editor__quick-list flex flex-wrap gap-2">
        <PlanTagBadge
          v-for="option in quickTagOptions"
          :key="option.label"
          :label="option.label"
          :color="option.color"
          surface="dark"
          clickable
          :active="selectedTagKeys.has(tagKey(option.label))"
          :disabled="disabled"
          @click="handleToggleQuickTag(option)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
/*仅保留色板深色抽屉边框穿透*/
.tag-editor__color-row :deep(.ui-color-picker__swatch) {
  border-color: color-mix(in srgb, var(--ui-color-text-on-dark) 32%, transparent);
}

.tag-editor__color-row :deep(.ui-color-picker__swatch.is-active) {
  outline-color: var(--ui-color-text-on-dark);
}
</style>
