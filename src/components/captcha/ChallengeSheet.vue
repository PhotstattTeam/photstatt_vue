<script setup lang="ts">
//底部滑入人机验证落地弹窗：背景滚动锁定、Tab 焦点循环、禁止遮罩/ESC 跳过
//z-index 位于侧边栏（3100）/下拉（4000）之上、UiMessageProvider（5000）之下，统一复用全局 useMessage()

import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { UiButton, UiText } from 'photstatt-ui'

import { acquireScrollLock, releaseScrollLock } from '@/utils/scroll-lock'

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
const sheetRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
let previouslyFocused: HTMLElement | null = null
let scrollLockHeld = false
let documentListenersAttached = false
let isUnmounted = false
let openSeq = 0

interface BackgroundSiblingState {
  element: HTMLElement
  hadInertAttr: boolean
  previousAriaHidden: string | null
}

let lockedBackgroundSiblings: BackgroundSiblingState[] = []

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false
    if (el.closest('[hidden], [inert]')) return false
    if (typeof window !== 'undefined') {
      const style = window.getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') return false
    }
    return true
  })
}

function isLiveOverlaySibling(el: HTMLElement): boolean {
  if (el.hasAttribute('aria-live')) return true
  const role = el.getAttribute('role')
  if (role === 'status' || role === 'alert') return true
  return (
    el.classList.contains('ui-message-container') ||
    el.classList.contains('ui-notification-container')
  )
}

function lockBackground(): void {
  if (lockedBackgroundSiblings.length > 0 || typeof document === 'undefined') return
  const sheetEl = sheetRef.value
  if (!sheetEl) return
  const states: BackgroundSiblingState[] = []

  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement)) continue
    if (child === sheetEl || child.contains(sheetEl)) continue
    if (isLiveOverlaySibling(child)) continue

    states.push({
      element: child,
      hadInertAttr: child.hasAttribute('inert'),
      previousAriaHidden: child.getAttribute('aria-hidden'),
    })

    child.setAttribute('inert', '')
    if ('inert' in child) {
      ;(child as HTMLElement & { inert: boolean }).inert = true
    }
    child.setAttribute('aria-hidden', 'true')
  }

  lockedBackgroundSiblings = states
}

function unlockBackground(): void {
  if (lockedBackgroundSiblings.length === 0) return

  for (const state of lockedBackgroundSiblings) {
    if (!state.hadInertAttr) {
      state.element.removeAttribute('inert')
      if ('inert' in state.element) {
        ;(state.element as HTMLElement & { inert: boolean }).inert = false
      }
    }
    if (state.previousAriaHidden === null) {
      state.element.removeAttribute('aria-hidden')
    } else {
      state.element.setAttribute('aria-hidden', state.previousAriaHidden)
    }
  }

  lockedBackgroundSiblings = []
}

function lockScroll(): void {
  if (scrollLockHeld) return
  acquireScrollLock()
  scrollLockHeld = true
}

function unlockScroll(): void {
  if (!scrollLockHeld) return
  releaseScrollLock()
  scrollLockHeld = false
}

//在 document 捕获阶段限制 Tab 焦点在弹窗内部循环，同时拦截 Escape 防止绕过验证
function handleDocumentKeydown(event: KeyboardEvent): void {
  if (!props.show) return

  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    return
  }

  if (event.key !== 'Tab') return

  const panel = panelRef.value
  if (!panel) return

  const focusable = getFocusableElements(panel)
  if (focusable.length === 0) {
    event.preventDefault()
    panel.focus()
    return
  }

  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null

  if (!active || active === panel || !panel.contains(active)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
    return
  }

  if (event.shiftKey && active === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

const LIVE_OVERLAY_SELECTOR =
  '.ui-message-container, .ui-notification-container, [aria-live], [role="status"], [role="alert"]'

//焦点意外移出弹窗时立即拉回弹窗内部（豁免全局消息/通知浮层，保证用户可与提示交互）
function handleDocumentFocusIn(event: FocusEvent): void {
  if (!props.show) return
  const panel = panelRef.value
  if (!panel) return
  const target = event.target instanceof Node ? event.target : null
  if (target && panel.contains(target)) return
  if (target instanceof HTMLElement && target.closest(LIVE_OVERLAY_SELECTOR)) return

  const focusable = getFocusableElements(panel)
  ;(focusable[0] ?? panel).focus({ preventScroll: true })
}

function attachDocumentListeners(): void {
  if (documentListenersAttached || typeof document === 'undefined') return
  document.addEventListener('keydown', handleDocumentKeydown, true)
  document.addEventListener('focusin', handleDocumentFocusIn, true)
  documentListenersAttached = true
}

function detachDocumentListeners(): void {
  if (!documentListenersAttached || typeof document === 'undefined') return
  document.removeEventListener('keydown', handleDocumentKeydown, true)
  document.removeEventListener('focusin', handleDocumentFocusIn, true)
  documentListenersAttached = false
}

function releaseModalEffects(): void {
  detachDocumentListeners()
  unlockBackground()
  unlockScroll()
}

function handleCancel(): void {
  if (props.busy) return
  emit('cancel')
}

watch(
  () => props.show,
  async (show) => {
    if (show) {
      const seq = ++openSeq
      previouslyFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      lockScroll()
      attachDocumentListeners()
      await nextTick()
      if (isUnmounted || seq !== openSeq || !props.show || !sheetRef.value) return
      lockBackground()
      panelRef.value?.focus({ preventScroll: true })
      return
    }

    openSeq += 1
    releaseModalEffects()
    if (previouslyFocused?.isConnected) {
      previouslyFocused.focus({ preventScroll: true })
    }
    previouslyFocused = null
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  isUnmounted = true
  openSeq += 1
  releaseModalEffects()
  previouslyFocused = null
})
</script>

<template>
  <Teleport to="body">
    <Transition name="challenge-sheet">
      <div
        v-if="show"
        ref="sheetRef"
        class="challenge-sheet fixed inset-0 z-[4500] flex items-end justify-center"
        role="presentation"
      >
        <div
          class="challenge-sheet__backdrop absolute inset-0 backdrop-blur-[5px]"
          aria-hidden="true"
        />
        <section
          ref="panelRef"
          class="challenge-sheet__panel relative z-[1] flex max-h-[88vh] min-h-[min(78vh,48rem)] w-[min(52rem,100%)] flex-col overflow-y-auto border-x border-t-[5px] border-x-line border-t-accent bg-panel px-7 py-6 text-ink outline-none max-[640px]:min-h-0 max-[640px]:p-4"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
        >
          <header
            class="flex items-start justify-between gap-3 border-b border-line-soft pb-3"
          >
            <div class="flex min-w-0 flex-col gap-1">
              <UiText v-if="eyebrow" level="meta" tag="span" class="text-accent!">
                {{ eyebrow }}
              </UiText>
              <h2 :id="titleId" class="ui-type-section m-0 text-ink">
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

          <div class="mt-5 flex flex-auto flex-col">
            <slot />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/*仅保留 color-mix 遮罩/阴影与 Vue Transition 滑入滑出动效*/
.challenge-sheet__backdrop {
  background: color-mix(in srgb, var(--ui-color-ink) 56%, transparent);
}

.challenge-sheet__panel {
  box-shadow: 0 -1.5rem 4rem color-mix(in srgb, var(--ui-color-ink) 32%, transparent);
}

.challenge-sheet-enter-active,
.challenge-sheet-leave-active {
  transition: opacity var(--ui-motion-base) var(--ui-ease-standard);
}

.challenge-sheet-leave-active {
  pointer-events: none;
}

.challenge-sheet-enter-active .challenge-sheet__panel,
.challenge-sheet-leave-active .challenge-sheet__panel {
  transition: transform var(--ui-motion-base) var(--ui-ease-standard);
}

.challenge-sheet-enter-from,
.challenge-sheet-leave-to {
  opacity: 0;
}

.challenge-sheet-enter-from .challenge-sheet__panel,
.challenge-sheet-leave-to .challenge-sheet__panel {
  transform: translateY(100%);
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
