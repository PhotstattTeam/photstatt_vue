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
const isTileDisabled = computed(
  () =>
    props.disabled ||
    props.status === 'loading' ||
    props.status === 'verifying' ||
    props.status === 'error' ||
    props.status === 'expired' ||
    props.status === 'rate-limited' ||
    props.status === 'disabled',
)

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
  if (props.status === 'error') return props.errorMessage || '题目加载失败，请重试。'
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
  if (isLoading.value || isVerifying.value || isRateLimited.value || props.disabled) return
  emit('refresh')
}

function handleReset(): void {
  if (isLoading.value || isVerifying.value) return
  emit('reset')
}
</script>

<template>
  <section class="image-challenge" :aria-labelledby="isRateLimited ? undefined : promptId">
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
      <div class="image-challenge__header">
        <UiText :id="promptId" level="item" tag="p" class="image-challenge__prompt">
          {{ prompt || '图像安全验证' }}
        </UiText>
        <UiText level="meta" tag="span" class="image-challenge__count" aria-hidden="true">
          {{ selectedCount }} / {{ tiles.length || 9 }}
        </UiText>
      </div>

      <UiSpin :show="isLoading" description="正在准备验证图片...">
        <div
          v-if="tiles.length > 0"
          class="image-challenge__grid"
          role="group"
          :aria-labelledby="promptId"
          :aria-describedby="statusId"
        >
          <button
            v-for="tile in tiles"
            :key="tile.id"
            type="button"
            class="image-challenge__tile"
            :class="{
              'image-challenge__tile--selected': selectedSet.has(tile.id),
              'image-challenge__tile--broken': failedTileIds.has(tile.id),
            }"
            :aria-label="tile.alt"
            :aria-pressed="selectedSet.has(tile.id)"
            :disabled="isTileDisabled"
            @click="toggleTile(tile.id)"
          >
            <img
              v-if="!failedTileIds.has(tile.id)"
              class="image-challenge__image"
              :src="tile.src"
              :alt="tile.alt"
              draggable="false"
              @error="handleTileImageError(tile.id)"
            />
            <span v-else class="image-challenge__fallback">
              <UiText level="meta" tag="span">图片加载失败</UiText>
            </span>

            <span
              v-if="selectedSet.has(tile.id)"
              class="image-challenge__check"
              aria-hidden="true"
            >
              ✓
            </span>
          </button>
        </div>

        <div v-else class="image-challenge__grid image-challenge__grid--placeholder" aria-hidden="true">
          <div v-for="slot in 9" :key="slot" class="image-challenge__tile image-challenge__tile--empty" />
        </div>
      </UiSpin>
    </template>

    <p
      :id="statusId"
      class="image-challenge__status ui-type-support"
      :class="{
        'image-challenge__status--error': status === 'error' || hasImageLoadError,
      }"
      :role="status === 'error' || isRateLimited ? 'alert' : 'status'"
      aria-live="polite"
    >
      {{ statusText }}
    </p>

    <p v-if="errorMessage && status === 'ready'" class="image-challenge__inline-error ui-type-support" role="alert">
      {{ errorMessage }}
    </p>

    <div class="image-challenge__actions">
      <UiButton
        v-if="isRateLimited && showReset"
        attr-type="button"
        size="small"
        secondary
        :disabled="isLoading || isVerifying"
        @click="handleReset"
      >
        重置验证（演示）
      </UiButton>

      <template v-else-if="!isRateLimited">
        <UiButton
          attr-type="button"
          size="small"
          secondary
          :disabled="isLoading || isVerifying || disabled"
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

<style scoped>
.image-challenge {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--ui-space-4);
}

.image-challenge__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--ui-space-3);
}

.image-challenge__prompt {
  margin: 0;
  color: var(--ui-color-text-on-light);
}

.image-challenge__count {
  flex: none;
  color: var(--ui-color-muted);
}

.image-challenge__grid {
  display: grid;
  width: min(36rem, 60vh, 100%);
  margin: 0 auto;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-space-3);
}

.image-challenge__tile {
  position: relative;
  aspect-ratio: 1;
  padding: 0;
  border: var(--ui-border-width) solid var(--ui-color-line);
  background: var(--ui-color-paper);
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    box-shadow var(--ui-motion-fast) var(--ui-ease-standard),
    opacity var(--ui-motion-fast) var(--ui-ease-standard);
}

.image-challenge__tile--empty {
  cursor: default;
  background: var(--ui-surface-subtle);
}

.image-challenge__tile:hover:not(:disabled) {
  border-color: var(--ui-color-line-strong);
}

.image-challenge__tile:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-color-accent);
  outline-offset: var(--ui-focus-ring-offset);
}

.image-challenge__tile--selected {
  border-color: var(--ui-color-accent);
  box-shadow: inset 0 0 0 2px var(--ui-color-accent);
}

.image-challenge__tile--broken {
  border-style: dashed;
}

.image-challenge__tile:disabled {
  cursor: not-allowed;
  opacity: 0.72;
}

.image-challenge__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.image-challenge__fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: var(--ui-space-2);
  color: var(--ui-color-muted);
  text-align: center;
}

.image-challenge__check {
  position: absolute;
  right: var(--ui-space-2);
  bottom: var(--ui-space-2);
  display: grid;
  width: 1.65rem;
  height: 1.65rem;
  place-items: center;
  border-radius: 2px;
  background: var(--ui-color-accent);
  color: var(--ui-color-text-on-dark);
  font-size: 0.875rem;
  font-weight: 700;
  line-height: 1;
}

.image-challenge__status {
  min-height: 1.35em;
  margin: 0;
  color: var(--ui-color-muted);
}

.image-challenge__status--error,
.image-challenge__inline-error {
  margin: 0;
  color: var(--ui-color-danger);
}

.image-challenge__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--ui-space-2);
  margin-top: auto;
  padding-top: var(--ui-space-2);
}

@media (max-width: 480px) {
  .image-challenge__actions > * {
    flex: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .image-challenge__tile {
    transition: none;
  }
}
</style>
