<script setup lang="ts">
//文章右侧「本页面索引」大纲导航：按标题层级缩进、滚动高亮与点击锚点平滑跳转

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { UiText } from 'photstatt-ui'

import type { MarkdownHeading } from '@/utils/markdown'

//声明大纲标题列表入参
const props = defineProps<{
  headings: readonly MarkdownHeading[]
}>()

//吸顶顶栏下方的阅读判定偏移量（像素）
const SCROLL_ACTIVATION_OFFSET = 120

//记录当前激活的标题锚点 ID
const activeId = ref('')
let rafId: number | null = null

//以当前文章出现的最高标题级别为基准计算相对缩进深度
const minLevel = computed(() => {
  if (props.headings.length === 0) return 2
  return Math.min(...props.headings.map((item) => item.level))
})

function resolveDepth(level: number): number {
  return Math.min(Math.max(level - minLevel.value, 0), 2)
}

//检测系统是否偏好减少动效
function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

//根据视口位置计算当前正在阅读的章节
function updateActiveHeading(): void {
  if (props.headings.length === 0) {
    activeId.value = ''
    return
  }

  //页面已滚动到底部时直接高亮最后一项
  const docEl = document.documentElement
  const nearBottom =
    window.innerHeight + window.scrollY >= docEl.scrollHeight - 24 && window.scrollY > 0
  if (nearBottom) {
    activeId.value = props.headings[props.headings.length - 1]?.id ?? ''
    return
  }

  let current = props.headings[0]?.id ?? ''
  for (const heading of props.headings) {
    const element = document.getElementById(heading.id)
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
  if (rafId !== null) return
  rafId = window.requestAnimationFrame(() => {
    rafId = null
    updateActiveHeading()
  })
}

//点击索引项平滑滚动至对应标题锚点
function handleSelectHeading(heading: MarkdownHeading): void {
  activeId.value = heading.id
  const target = document.getElementById(heading.id)
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    })
  }
}

//切换文章时重置激活项并等待正文 DOM 挂载后同步位置
watch(
  () => props.headings,
  async (nextHeadings) => {
    activeId.value = nextHeadings[0]?.id ?? ''
    await nextTick()
    updateActiveHeading()
  },
  { immediate: true },
)

onMounted(() => {
  window.addEventListener('scroll', scheduleScrollSync, { passive: true })
  window.addEventListener('resize', scheduleScrollSync, { passive: true })
  updateActiveHeading()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleScrollSync)
  window.removeEventListener('resize', scheduleScrollSync)
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
})
</script>

<template>
  <aside v-if="headings.length > 0" class="docs-toc" aria-label="本页面索引">
    <div class="docs-toc__panel">
      <div class="docs-toc__header">
        <svg
          class="docs-toc__icon"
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
        <UiText level="support" tag="p" class="docs-toc__title">本页面索引</UiText>
      </div>

      <nav class="docs-toc__nav" aria-label="章节锚点导航">
        <ul class="docs-toc__list">
          <li
            v-for="heading in headings"
            :key="heading.id"
            class="docs-toc__item"
            :class="`docs-toc__item--depth-${resolveDepth(heading.level)}`"
          >
            <a
              :href="`#${heading.id}`"
              class="docs-toc__link"
              :class="{
                'docs-toc__link--active': activeId === heading.id,
                'docs-toc__link--top': resolveDepth(heading.level) === 0,
              }"
              :aria-current="activeId === heading.id ? 'location' : undefined"
              @click.prevent="handleSelectHeading(heading)"
            >
              <span class="docs-toc__dot" aria-hidden="true" />
              <span class="docs-toc__text">{{ heading.text }}</span>
            </a>
          </li>
        </ul>
      </nav>
    </div>
  </aside>
</template>

<style scoped>
.docs-toc {
  position: sticky;
  top: calc(var(--ui-space-5) + 3.5rem);
  align-self: start;
  width: 100%;
}

.docs-toc__panel {
  max-height: calc(100vh - 7.5rem);
  padding: var(--ui-space-4);
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  overflow-y: auto;
}

.docs-toc__header {
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
  padding: 0 var(--ui-space-2) var(--ui-space-3);
  margin-bottom: var(--ui-space-2);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.docs-toc__icon {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--ui-color-accent);
}

.docs-toc__title {
  margin: 0;
  color: var(--ui-color-text-on-light);
  font-weight: 600;
}

.docs-toc__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.docs-toc__item--depth-1 {
  padding-left: var(--ui-space-3);
}

.docs-toc__item--depth-2 {
  padding-left: var(--ui-space-6);
}

.docs-toc__link {
  display: flex;
  align-items: flex-start;
  gap: var(--ui-space-2);
  padding: var(--ui-space-2) var(--ui-space-2);
  color: var(--ui-color-muted);
  font-size: 0.85rem;
  line-height: 1.45;
  text-decoration: none;
  border-radius: var(--ui-radius);
  transition:
    color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-toc__link--top {
  color: var(--ui-color-muted-strong);
  font-weight: 600;
}

.docs-toc__link:hover {
  color: var(--ui-color-text-on-light);
  background: var(--ui-surface-hover);
}

.docs-toc__link--active,
.docs-toc__link--active:hover {
  color: var(--ui-color-accent);
  background: color-mix(in srgb, var(--ui-color-accent) 12%, transparent);
  font-weight: 600;
}

:global([data-ui-theme='dark']) .docs-toc__link--active,
:global([data-ui-theme='dark']) .docs-toc__link--active:hover {
  background: color-mix(in srgb, var(--ui-color-accent) 20%, transparent);
}

.docs-toc__link:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: -2px;
}

.docs-toc__dot {
  flex: none;
  width: 0.375rem;
  height: 0.375rem;
  margin-top: 0.42rem;
  border-radius: 50%;
  background: var(--ui-color-line-strong);
  transition: background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-toc__link--top .docs-toc__dot {
  background: var(--ui-color-muted);
}

.docs-toc__link--active .docs-toc__dot {
  background: var(--ui-color-accent);
}

.docs-toc__text {
  min-width: 0;
  word-break: break-word;
}
</style>
