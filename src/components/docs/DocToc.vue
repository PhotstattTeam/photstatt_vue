<script setup lang="ts">
//文章右侧「本页面索引」大纲导航：按标题层级缩进、滚动高亮与点击锚点平滑跳转
//二期如组件库 UiAnchor 支持 3 级缩进与触底高亮，可直接替换本组件。

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { UiText } from 'photstatt-ui'

import type { MarkdownHeading } from '@/utils/markdown'

//声明大纲标题列表入参与标题选择事件
const props = defineProps<{
  headings: readonly MarkdownHeading[]
}>()

const emit = defineEmits<{
  'select-heading': [id: string]
}>()

//吸顶顶栏下方的阅读判定偏移量（像素）
const SCROLL_ACTIVATION_OFFSET = 120
const CLICK_LOCK_DURATION_MS = 450

//记录当前激活的标题锚点 ID 与元素缓存
const activeId = ref('')
let rafId: number | null = null
let clickLockTimer: number | null = null
let isUnmounted = false
let lockNearBottomUntil = 0
let headingElements = new Map<string, HTMLElement>()

function clearClickLockTimer(): void {
  if (clickLockTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(clickLockTimer)
    clickLockTimer = null
  }
}

//以当前文章出现的最高标题级别为基准，预计算每项缩进深度
const tocItems = computed(() => {
  if (props.headings.length === 0) return []
  const minLevel = Math.min(...props.headings.map((item) => item.level))
  return props.headings.map((heading) => ({
    ...heading,
    depth: Math.min(Math.max(heading.level - minLevel, 0), 2),
  }))
})

//检测系统是否偏好减少动效
function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

//按需解析并缓存标题 DOM 元素；若旧节点未连接（例如 Transition out-in 切换期间）则即时重新探测
function resolveHeadingElement(id: string): HTMLElement | null {
  const cached = headingElements.get(id)
  if (cached && cached.isConnected) return cached
  if (typeof document === 'undefined') return null
  const found = document.getElementById(id)
  if (found) {
    headingElements.set(id, found)
  } else {
    headingElements.delete(id)
  }
  return found
}

//根据视口位置计算当前正在阅读的章节
function updateActiveHeading(): void {
  if (isUnmounted) return
  if (props.headings.length === 0) {
    activeId.value = ''
    return
  }

  //点击目录项平滑滚动期间暂缓滚动扫描覆盖选中项，避免沿途经过章节一路闪烁
  const now = Date.now()
  if (now < lockNearBottomUntil) return

  const docEl = document.documentElement
  const scrollableDistance = Math.max(0, docEl.scrollHeight - window.innerHeight)
  const nearBottom =
    scrollableDistance > 80 &&
    window.innerHeight + window.scrollY >= docEl.scrollHeight - 4 &&
    window.scrollY >= Math.min(120, Math.floor(scrollableDistance * 0.85))
  if (nearBottom) {
    activeId.value = props.headings[props.headings.length - 1]?.id ?? ''
    return
  }

  let current = props.headings[0]?.id ?? ''
  for (const heading of props.headings) {
    const element = resolveHeadingElement(heading.id)
    if (!element) continue
    if (element.getBoundingClientRect().top <= SCROLL_ACTIVATION_OFFSET) {
      current = heading.id
    } else {
      break
    }
  }
  activeId.value = current
}

//用 rAF 合并高频滚动事件
function scheduleScrollSync(): void {
  if (isUnmounted || rafId !== null) return
  rafId = window.requestAnimationFrame(() => {
    rafId = null
    updateActiveHeading()
  })
}

//点击索引项滚动至对应标题锚点；减弱动效模式下立即同步高亮而不加 450ms 锁定
function handleSelectHeading(heading: MarkdownHeading): void {
  activeId.value = heading.id
  clearClickLockTimer()
  const reduced = prefersReducedMotion()
  if (reduced) {
    lockNearBottomUntil = 0
  } else {
    lockNearBottomUntil = Date.now() + CLICK_LOCK_DURATION_MS
    if (typeof window !== 'undefined') {
      clickLockTimer = window.setTimeout(() => {
        clickLockTimer = null
        lockNearBottomUntil = 0
        updateActiveHeading()
      }, CLICK_LOCK_DURATION_MS + 10)
    }
  }
  emit('select-heading', heading.id)
  const target = resolveHeadingElement(heading.id)
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    })
  }
}

function refresh(): void {
  clearClickLockTimer()
  lockNearBottomUntil = 0
  headingElements = new Map()
  updateActiveHeading()
}

defineExpose({ refresh })

//切换文章时重置缓存、点击锁与激活项，并在 DOM 更新后同步位置（保留 onMounted 负责首轮挂载定位）
watch(
  () => props.headings,
  async (nextHeadings) => {
    clearClickLockTimer()
    lockNearBottomUntil = 0
    headingElements = new Map()
    activeId.value = nextHeadings[0]?.id ?? ''
    await nextTick()
    if (isUnmounted) return
    updateActiveHeading()
  },
)

onMounted(() => {
  activeId.value = props.headings[0]?.id ?? ''
  window.addEventListener('scroll', scheduleScrollSync, { passive: true })
  window.addEventListener('resize', scheduleScrollSync, { passive: true })
  updateActiveHeading()
})

onBeforeUnmount(() => {
  isUnmounted = true
  clearClickLockTimer()
  headingElements.clear()
  window.removeEventListener('scroll', scheduleScrollSync)
  window.removeEventListener('resize', scheduleScrollSync)
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
})
</script>

<template>
  <aside
    v-if="headings.length > 0"
    class="docs-toc sticky top-[calc(var(--ui-space-5)+3.5rem)] w-full self-start"
    aria-label="本页面索引"
  >
    <div
      class="docs-toc__panel max-h-[calc(100vh-7.5rem)] overflow-y-auto rounded-ui border border-line bg-paper p-4"
    >
      <div class="mb-2 flex items-center gap-2 border-b border-line-soft px-2 pb-3">
        <svg
          class="size-4 flex-none text-accent"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          aria-hidden="true"
        >
          <line x1="5.5" y1="4" x2="13.5" y2="4" />
          <line x1="5.5" y1="8" x2="13.5" y2="8" />
          <line x1="5.5" y1="12" x2="11.5" y2="12" />
          <circle cx="2.75" cy="4" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="2.75" cy="8" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="2.75" cy="12" r="0.9" fill="currentColor" stroke="none" />
        </svg>
        <UiText level="support" tag="p" class="docs-toc__title m-0 font-semibold text-ink!">
          本页面索引
        </UiText>
      </div>

      <nav aria-label="章节锚点导航">
        <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
          <li
            v-for="heading in tocItems"
            :key="heading.id"
            :class="[
              `docs-toc__item--depth-${heading.depth}`,
              heading.depth === 1 ? 'pl-3' : heading.depth === 2 ? 'pl-6' : '',
            ]"
          >
            <a
              :href="`#${heading.id}`"
              class="docs-toc__link flex items-start gap-2 rounded-ui p-2 text-[0.85rem] leading-[1.45] no-underline transition-[color,background-color] duration-120 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
              :class="[
                activeId === heading.id
                  ? 'docs-toc__link--active font-semibold text-accent!'
                  : heading.depth === 0
                    ? 'font-semibold text-muted-strong hover:bg-hover hover:text-ink'
                    : 'text-muted hover:bg-hover hover:text-ink',
              ]"
              :aria-current="activeId === heading.id ? 'location' : undefined"
              @click.prevent="handleSelectHeading(heading)"
            >
              <span
                class="mt-[0.42rem] size-[0.375rem] flex-none rounded-full transition-colors duration-120"
                :class="
                  activeId === heading.id
                    ? 'bg-accent'
                    : heading.depth === 0
                      ? 'bg-muted'
                      : 'bg-line-strong'
                "
                aria-hidden="true"
              />
              <span class="min-w-0 break-words">{{ heading.text }}</span>
            </a>
          </li>
        </ul>
      </nav>
    </div>
  </aside>
</template>

<style scoped>
/*仅保留当前高亮大纲项的 color-mix 背景*/
.docs-toc__link--active,
.docs-toc__link--active:hover {
  background: color-mix(in srgb, var(--ui-color-accent) 12%, transparent);
}

:global([data-ui-theme='dark']) .docs-toc__link--active,
:global([data-ui-theme='dark']) .docs-toc__link--active:hover {
  background: color-mix(in srgb, var(--ui-color-accent) 20%, transparent);
}
</style>
