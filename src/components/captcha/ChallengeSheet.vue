<script setup lang="ts">
//底部滑入人机验证落地弹窗：背景滚动锁定、Tab 焦点循环、禁止遮罩/ESC 跳过
//z-index 位于侧边栏（3100）/下拉（4000）之上、UiMessageProvider（5000）之下，统一复用全局 useMessage()

import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { UiButton, UiText } from 'photstatt-ui'

const props = withDefaults(
  defineProps<{
    show: boolean
    title: string
    eyebrow?: string
    showCancel?: boolean
    cancelLabel?: string
    busy?: boolean
  }>(),
  {
    eyebrow: 'HUMAN VERIFICATION',
    showCancel: true,
    cancelLabel: '返回修改',
    busy: false,
  },
)

const emit = defineEmits<{
  cancel: []
}>()

const titleId = useId()
const panelRef = ref<HTMLElement | null>(null)
let previouslyFocused: HTMLElement | null = null
let scrollLocked = false
let previousOverflow = ''

function lockScroll(): void {
  if (scrollLocked || typeof document === 'undefined') return
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  scrollLocked = true
}

function unlockScroll(): void {
  if (!scrollLocked || typeof document === 'undefined') return
  document.body.style.overflow = previousOverflow
  scrollLocked = false
}

//限制 Tab 焦点在弹窗内部循环，同时忽略 Escape 防止绕过验证
function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    return
  }

  if (event.key !== 'Tab') return

  const focusable = panelRef.value?.querySelectorAll<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )
  if (!focusable?.length) return

  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (!first || !last) return

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

function handleCancel(): void {
  if (props.busy) return
  emit('cancel')
}

watch(
  () => props.show,
  async (show) => {
    if (show) {
      previouslyFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      lockScroll()
      await nextTick()
      panelRef.value?.focus()
      return
    }

    unlockScroll()
    previouslyFocused?.focus()
    previouslyFocused = null
  },
  { immediate: true },
)

onBeforeUnmount(unlockScroll)
</script>

<template>
  <Teleport to="body">
    <Transition name="challenge-sheet">
      <div v-if="show" class="challenge-sheet" role="presentation">
        <div class="challenge-sheet__backdrop" aria-hidden="true" />
        <section
          ref="panelRef"
          class="challenge-sheet__panel"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
          @keydown="handleKeydown"
        >
          <header class="challenge-sheet__header">
            <div class="challenge-sheet__heading">
              <UiText v-if="eyebrow" level="meta" tag="span" class="challenge-sheet__eyebrow">
                {{ eyebrow }}
              </UiText>
              <h2 :id="titleId" class="challenge-sheet__title ui-type-section">
                {{ title }}
              </h2>
            </div>

            <UiButton
              v-if="showCancel"
              attr-type="button"
              size="tiny"
              tertiary
              :disabled="busy"
              @click="handleCancel"
            >
              {{ cancelLabel }}
            </UiButton>
          </header>

          <div class="challenge-sheet__body">
            <slot />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.challenge-sheet {
  position: fixed;
  inset: 0;
  z-index: 4500;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.challenge-sheet__backdrop {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--ui-color-ink) 56%, transparent);
  backdrop-filter: blur(5px);
}

.challenge-sheet__panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(52rem, 100%);
  min-height: min(78vh, 48rem);
  max-height: 88vh;
  padding: var(--ui-space-6) var(--ui-space-7);
  border-top: var(--ui-border-width-accent) solid var(--ui-color-accent);
  border-right: var(--ui-border-width) solid var(--ui-color-line);
  border-left: var(--ui-border-width) solid var(--ui-color-line);
  background: var(--ui-surface-panel);
  color: var(--ui-color-text-on-light);
  box-shadow: 0 -1.5rem 4rem color-mix(in srgb, var(--ui-color-ink) 32%, transparent);
  overflow-y: auto;
  outline: none;
}

.challenge-sheet__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--ui-space-3);
  padding-bottom: var(--ui-space-3);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.challenge-sheet__heading {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  min-width: 0;
}

.challenge-sheet__eyebrow {
  color: var(--ui-color-accent);
}

.challenge-sheet__title {
  margin: 0;
  color: var(--ui-color-text-on-light);
}

.challenge-sheet__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  margin-top: var(--ui-space-5);
}

.challenge-sheet-enter-active,
.challenge-sheet-leave-active {
  transition: opacity var(--ui-motion-base) var(--ui-ease-standard);
}

.challenge-sheet-enter-active .challenge-sheet__panel,
.challenge-sheet-leave-active .challenge-sheet__panel {
  transition: transform 220ms var(--ui-ease-standard);
}

.challenge-sheet-enter-from,
.challenge-sheet-leave-to {
  opacity: 0;
}

.challenge-sheet-enter-from .challenge-sheet__panel,
.challenge-sheet-leave-to .challenge-sheet__panel {
  transform: translateY(100%);
}

@media (max-width: 640px) {
  .challenge-sheet__panel {
    min-height: 0;
    padding: var(--ui-space-4);
  }
}

@media (prefers-reduced-motion: reduce) {
  .challenge-sheet-enter-active,
  .challenge-sheet-leave-active,
  .challenge-sheet-enter-active .challenge-sheet__panel,
  .challenge-sheet-leave-active .challenge-sheet__panel {
    transition: none;
  }
}
</style>
