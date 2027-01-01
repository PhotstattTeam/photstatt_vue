<script setup lang="ts">
//纯展示 3×3 九宫格人机验证组件
//不接触图片分类 value 与答案，仅接收不透明 tile id / src / alt，二期切后端无需改动

import { computed, ref, useId, watch } from 'vue'
import { UiAlert, UiButton, UiSpin, UiText } from 'photstatt-ui'

import type { CaptchaTile } from '@/services/captcha/types'

export type ImageChallengeStatus =
  | 'ready'
  | 'loading'
  | 'verifying'
  | 'error'
  | 'expired'
  | 'rate-limited'
  | 'disabled'

const props = withDefaults(
  defineProps<{
    prompt: string
    tiles: CaptchaTile[]
    modelValue: string[]
    status?: ImageChallengeStatus
    disabled?: boolean
    errorMessage?: string
    submitLabel?: string
    lockRemainingSeconds?: number
    showReset?: boolean
    showDebugAutoSelect?: boolean
  }>(),
  {
    status: 'ready',
    disabled: false,
    errorMessage: '',
    submitLabel: '验证',
    lockRemainingSeconds: 0,
    showReset: false,
    showDebugAutoSelect: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
  submit: []
  refresh: []
  reset: []
  'debug-auto-select': []
}>()

const promptId = useId()
const statusId = useId()
const failedTileIds = ref<Set<string>>(new Set())

//切换新题时清空单图加载失败状态
watch(
  () => props.tiles,
  () => {
    failedTileIds.value = new Set()
  },
)

const selectedSet = computed(() => new Set(props.modelValue))
const selectedCount = computed(() => props.modelValue.length)
const isLoading = computed(() => props.status === 'loading')
const isVerifying = computed(() => props.status === 'verifying')
const isRateLimited = computed(() => props.status === 'rate-limited')
const isInteractive = computed(() => props.status === 'ready' && !props.disabled)
const isTileDisabled = computed(() => !isInteractive.value)

const hasImageLoadError = computed(() => failedTileIds.value.size > 0)

const statusText = computed(() => {
  if (isLoading.value) return '正在加载验证图片…'
  if (isVerifying.value) return '正在核验选择，请稍候…'
  if (isRateLimited.value) {
    return props.lockRemainingSeconds > 0
      ? `连续验证失败过多，请在 ${props.lockRemainingSeconds} 秒后重试。`
      : '连续验证失败过多，请稍后重试。'
  }
  if (props.status === 'expired') return '当前题目已过期，请点击“换一组”重新获取。'
  if (props.status === 'disabled') return '当前验证暂不可用。'
  if (props.status === 'error') {
    return props.errorMessage ? '请点击“换一组”重新获取验证题目。' : '题目加载失败，请重试。'
  }
  if (hasImageLoadError.value) return '部分图片加载失败，可点击“换一组”重新加载。'
  if (selectedCount.value === 0) return '请点击选择所有符合条件的图片。'
  return `已选择 ${selectedCount.value} 张图片，确认后点击验证。`
})

function handleTileImageError(tileId: string): void {
  if (failedTileIds.value.has(tileId)) return
  const next = new Set(failedTileIds.value)
  next.add(tileId)
  failedTileIds.value = next
}

function toggleTile(tileId: string): void {
  if (!isInteractive.value) return

  const next = new Set(selectedSet.value)
  if (next.has(tileId)) next.delete(tileId)
  else next.add(tileId)
  emit('update:modelValue', [...next])
}

function handleSubmit(): void {
  if (!isInteractive.value || selectedCount.value === 0) return
  emit('submit')
}

function handleRefresh(): void {
  if (
    isLoading.value ||
    isVerifying.value ||
    isRateLimited.value ||
    props.disabled ||
    props.status === 'disabled'
  ) {
    return
  }
  emit('refresh')
}

function handleReset(): void {
  if (isLoading.value || isVerifying.value || props.disabled || props.status === 'disabled') return
  emit('reset')
}
</script>

<template>
  <section
    class="flex flex-auto flex-col gap-4"
    :aria-labelledby="isRateLimited ? undefined : promptId"
  >
    <UiAlert
      v-if="isRateLimited"
      type="warning"
      title="验证次数过多"
      :description="
        lockRemainingSeconds > 0
          ? `连续选错次数已达上限，已临时锁定，请等待 ${lockRemainingSeconds} 秒后自动恢复。`
          : '连续选错次数已达上限，请稍后再试。'
      "
    />

    <UiAlert
      v-else-if="status === 'error' && errorMessage"
      type="error"
      title="题库暂不可用"
      :description="errorMessage"
    />

    <template v-if="!isRateLimited">
      <div class="flex items-start justify-between gap-3">
        <UiText :id="promptId" level="item" tag="p" class="m-0 text-ink!">
          {{ prompt || '图像安全验证' }}
        </UiText>
        <UiText level="meta" tag="span" class="flex-none text-muted!" aria-hidden="true">
          {{ selectedCount }} / {{ tiles.length || 9 }}
        </UiText>
      </div>

      <UiSpin :show="isLoading" description="正在准备验证图片...">
        <div
          v-if="tiles.length > 0"
          class="mx-auto grid w-[min(36rem,60vh,100%)] grid-cols-3 gap-3"
          role="group"
          :aria-labelledby="promptId"
          :aria-describedby="statusId"
        >
          <button
            v-for="tile in tiles"
            :key="tile.id"
            type="button"
            class="image-challenge__tile relative aspect-square cursor-pointer overflow-hidden border border-line bg-paper p-0 transition-[border-color,box-shadow,opacity] duration-120 hover:not-disabled:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-[0.72] motion-reduce:transition-none"
            :class="{
              'border-accent!': selectedSet.has(tile.id),
              'border-dashed': failedTileIds.has(tile.id),
            }"
            :aria-label="tile.alt"
            :aria-pressed="selectedSet.has(tile.id)"
            :disabled="isTileDisabled"
            @click="toggleTile(tile.id)"
          >
            <img
              v-if="!failedTileIds.has(tile.id)"
              class="image-challenge__image block size-full object-cover"
              :src="tile.src"
              alt=""
              draggable="false"
              @error="handleTileImageError(tile.id)"
            />
            <span
              v-else
              class="flex size-full items-center justify-center p-2 text-center text-muted"
            >
              <UiText level="meta" tag="span">图片加载失败</UiText>
            </span>

            <span
              v-if="selectedSet.has(tile.id)"
              class="pointer-events-none absolute inset-0 border-2 border-accent"
              aria-hidden="true"
            />

            <span
              v-if="selectedSet.has(tile.id)"
              class="image-challenge__check absolute right-2 bottom-2 grid size-[1.65rem] place-items-center rounded-ui bg-accent text-sm leading-none font-bold text-on-dark"
              aria-hidden="true"
            >
              ✓
            </span>
          </button>
        </div>

        <div
          v-else-if="isLoading"
          class="mx-auto grid w-[min(36rem,60vh,100%)] grid-cols-3 gap-3"
          aria-hidden="true"
        >
          <div
            v-for="slot in 9"
            :key="slot"
            class="relative aspect-square cursor-default overflow-hidden border border-line bg-subtle p-0"
          />
        </div>
      </UiSpin>
    </template>

    <p
      v-if="!isRateLimited"
      :id="statusId"
      class="ui-type-support m-0 min-h-[1.35em]"
      :class="status === 'error' || hasImageLoadError ? 'text-danger!' : 'text-muted!'"
      :role="status === 'error' ? 'alert' : 'status'"
      aria-live="polite"
    >
      {{ statusText }}
    </p>

    <p v-if="errorMessage && status === 'ready'" class="ui-type-support m-0 text-danger!" role="alert">
      {{ errorMessage }}
    </p>

    <div
      class="mt-auto flex flex-wrap items-center justify-end gap-2 pt-2 max-[480px]:[&>*]:flex-1"
    >
      <UiButton
        v-if="isRateLimited && showReset"
        attr-type="button"
        size="small"
        secondary
        :disabled="isLoading || isVerifying || disabled || status === 'disabled'"
        @click="handleReset"
      >
        重置验证（演示）
      </UiButton>

      <template v-else-if="!isRateLimited">
        <UiButton
          attr-type="button"
          size="small"
          secondary
          :disabled="isLoading || isVerifying || disabled || status === 'disabled'"
          @click="handleRefresh"
        >
          换一组
        </UiButton>

        <UiButton
          v-if="showDebugAutoSelect"
          attr-type="button"
          size="small"
          tertiary
          :disabled="!isInteractive"
          @click="emit('debug-auto-select')"
        >
          自动选择答案（DEV）
        </UiButton>

        <UiButton
          attr-type="button"
          type="primary"
          size="small"
          :loading="isVerifying"
          :disabled="!isInteractive || selectedCount === 0"
          @click="handleSubmit"
        >
          {{ submitLabel }}
        </UiButton>
      </template>
    </div>
  </section>
</template>
