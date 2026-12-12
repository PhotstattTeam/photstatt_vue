<script setup lang="ts">
//文档中心左侧可折叠目录树与移动端折叠栏
//二期扩展多级目录时，可递归渲染子分类节点。

import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { UiText, useHoverFrame } from 'photstatt-ui'

import type { DocArticle, DocCategory, DocCategoryId } from '@/types/Docs'
import { sortDocArticles } from '@/utils/docs'

//声明目录树数据与当前选中状态入参
const props = defineProps<{
  categories: readonly DocCategory[]
  articles: readonly DocArticle[]
  activeCategoryId: DocCategoryId | null
  activeSlug: string
  expandedCategories: readonly DocCategoryId[]
}>()

//声明目录点击事件
const emit = defineEmits<{
  (e: 'select-root'): void
  (e: 'select-category', categoryId: DocCategoryId): void
}>()

//控制移动端目录抽屉展开态
const mobileOpen = ref(false)

//按分类动态分组并排序后的文章映射
const articlesByCategory = computed<Record<string, DocArticle[]>>(() => {
  const sorted = sortDocArticles(props.articles)
  const grouped: Record<string, DocArticle[]> = {}
  for (const category of props.categories) {
    grouped[category.id] = []
  }
  for (const article of sorted) {
    const bucket = grouped[article.categoryId]
    if (bucket) {
      bucket.push(article)
    } else {
      grouped[article.categoryId] = [article]
    }
  }
  return grouped
})

//计算当前顶部根项是否处于激活态
const isRootActive = computed(() => !props.activeSlug && props.activeCategoryId === null)

//生成移动端折叠条展示的当前位置文案
const currentLocationLabel = computed(() => {
  if (props.activeSlug) {
    const matched = props.articles.find((item) => item.slug === props.activeSlug)
    if (matched) return matched.title
  }
  if (props.activeCategoryId) {
    const category = props.categories.find((item) => item.id === props.activeCategoryId)
    if (category) return category.label
  }
  return '全部帮助文档'
})

//配置目录栏共享悬停框
const navRef = ref<HTMLElement | null>(null)
const {
  frameStyle,
  handlePointerOver,
  handlePointerLeave,
  handleFocusIn,
  handleFocusOut,
  refresh,
} = useHoverFrame({
  container: navRef,
  itemSelector: '.docs-tree__interactive',
})

//判断指定分类当前是否已展开
function isExpanded(categoryId: DocCategoryId): boolean {
  return props.expandedCategories.includes(categoryId)
}

//响应顶部“帮助文档”根项点击
function handleSelectRoot(): void {
  mobileOpen.value = false
  emit('select-root')
}

//响应分类文件夹点击
function handleSelectCategory(categoryId: DocCategoryId): void {
  emit('select-category', categoryId)
}

//选中文章后在移动端自动收起目录面板
function handleArticleClick(): void {
  mobileOpen.value = false
}

//展开项或路由变化后重测共享悬停框位置
watch(
  [() => props.expandedCategories.length, () => props.activeSlug, mobileOpen],
  async () => {
    await nextTick()
    refresh()
  },
)
</script>

<template>
  <aside class="docs-sidebar" aria-label="帮助文档目录">
    <button
      type="button"
      class="docs-sidebar__mobile-toggle"
      :aria-expanded="mobileOpen"
      aria-controls="docs-sidebar-panel"
      @click="mobileOpen = !mobileOpen"
    >
      <span class="docs-sidebar__mobile-info">
        <UiText level="meta" tag="span" class="docs-sidebar__mobile-label">文档目录</UiText>
        <UiText level="support" tag="span" class="docs-sidebar__mobile-current">
          {{ currentLocationLabel }}
        </UiText>
      </span>
      <svg
        class="docs-sidebar__mobile-chevron"
        :class="{ 'docs-sidebar__mobile-chevron--open': mobileOpen }"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        aria-hidden="true"
      >
        <polyline points="4,6 8,10 12,6" />
      </svg>
    </button>

    <div
      id="docs-sidebar-panel"
      class="docs-sidebar__panel"
      :class="{ 'docs-sidebar__panel--open': mobileOpen }"
    >
      <nav
        ref="navRef"
        class="docs-tree"
        aria-label="文档分类目录"
        @pointerover="handlePointerOver"
        @pointerleave="handlePointerLeave"
        @focusin="handleFocusIn"
        @focusout="handleFocusOut"
      >
        <span class="ui-hover-frame" :style="frameStyle" aria-hidden="true" />

        <button
          type="button"
          class="docs-tree__root docs-tree__interactive"
          :class="{ 'docs-tree__root--active': isRootActive }"
          :aria-current="isRootActive ? 'page' : undefined"
          @click="handleSelectRoot"
        >
          <svg
            class="docs-tree__book-icon"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            aria-hidden="true"
          >
            <path d="M3 4.5C5.2 4.5 7.6 5.1 10 6.5C12.4 5.1 14.8 4.5 17 4.5V15.5C14.8 15.5 12.4 16.1 10 17.5C7.6 16.1 5.2 15.5 3 15.5V4.5Z" />
            <line x1="10" y1="6.5" x2="10" y2="17.5" />
          </svg>
          <span class="docs-tree__root-label ui-type-item">帮助文档</span>
        </button>

        <ul class="docs-tree__groups">
          <li v-for="category in categories" :key="category.id" class="docs-tree__group">
            <button
              type="button"
              class="docs-tree__folder docs-tree__interactive"
              :class="{
                'docs-tree__folder--active': !activeSlug && activeCategoryId === category.id,
              }"
              :aria-expanded="isExpanded(category.id)"
              @click="handleSelectCategory(category.id)"
            >
              <svg
                class="docs-tree__chevron"
                :class="{ 'docs-tree__chevron--open': isExpanded(category.id) }"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                aria-hidden="true"
              >
                <polyline points="6,3.5 10.5,8 6,12.5" />
              </svg>

              <svg
                class="docs-tree__folder-icon"
                viewBox="0 0 18 18"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                aria-hidden="true"
              >
                <path d="M2.25 4.25H7.25L8.75 6H15.75V14H2.25V4.25Z" />
              </svg>

              <span class="docs-tree__folder-label ui-type-body">{{ category.label }}</span>
              <span class="docs-tree__count ui-type-meta">
                {{ articlesByCategory[category.id]?.length ?? 0 }}
              </span>
            </button>

            <ul v-if="isExpanded(category.id)" class="docs-tree__articles">
              <li
                v-for="article in articlesByCategory[category.id] ?? []"
                :key="article.slug"
                class="docs-tree__article-item"
              >
                <RouterLink
                  :to="`/docs/${article.slug}`"
                  class="docs-tree__article docs-tree__interactive ui-type-support"
                  :class="{ 'docs-tree__article--active': activeSlug === article.slug }"
                  :aria-current="activeSlug === article.slug ? 'page' : undefined"
                  @click="handleArticleClick"
                >
                  {{ article.title }}
                </RouterLink>
              </li>
            </ul>
          </li>
        </ul>
      </nav>
    </div>
  </aside>
</template>

<style scoped>
.docs-sidebar {
  position: sticky;
  top: calc(var(--ui-space-5) + 3.5rem);
  align-self: start;
  width: 100%;
}

.docs-sidebar__mobile-toggle {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-3);
  width: 100%;
  padding: var(--ui-space-3) var(--ui-space-4);
  color: var(--ui-color-text-on-light);
  text-align: left;
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  cursor: pointer;
}

.docs-sidebar__mobile-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.docs-sidebar__mobile-label {
  margin: 0;
  color: var(--ui-color-accent);
}

.docs-sidebar__mobile-current {
  margin: 0;
  color: var(--ui-color-text-on-light);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docs-sidebar__mobile-chevron {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--ui-color-muted);
  transition: transform var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-sidebar__mobile-chevron--open {
  transform: rotate(180deg);
}

.docs-sidebar__panel {
  min-height: 28rem;
  max-height: calc(100vh - 7.5rem);
  padding: var(--ui-space-4);
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  overflow-y: auto;
}

.docs-tree {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-3);
}

.docs-tree .ui-hover-frame {
  --ui-hover-frame-color: var(--ui-color-line-strong);
}

.docs-tree__root {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
  width: 100%;
  padding: var(--ui-space-3);
  color: var(--ui-color-text-on-light);
  text-align: left;
  background: var(--ui-surface-subtle);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  cursor: pointer;
  transition:
    background-color var(--ui-motion-fast) var(--ui-ease-standard),
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    color var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-tree__root--active {
  color: var(--ui-color-text-on-light);
  border-color: var(--ui-color-accent);
  background: color-mix(in srgb, var(--ui-color-accent) 12%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .docs-tree__root--active {
  background: color-mix(in srgb, var(--ui-color-accent) 18%, var(--ui-surface-subtle));
}

.docs-tree__book-icon {
  flex: none;
  width: 1.125rem;
  height: 1.125rem;
  color: var(--ui-color-accent);
}

.docs-tree__root-label {
  font-weight: 600;
}

.docs-tree__groups,
.docs-tree__articles {
  margin: 0;
  padding: 0;
  list-style: none;
}

.docs-tree__groups {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
}

.docs-tree__folder {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--ui-space-2);
  width: 100%;
  padding: var(--ui-space-2) var(--ui-space-2);
  color: var(--ui-color-muted-strong);
  text-align: left;
  background: transparent;
  border: var(--ui-border-width) solid transparent;
  cursor: pointer;
  transition:
    color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard),
    border-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-tree__folder:hover,
.docs-tree__folder--active {
  color: var(--ui-color-text-on-light);
}

.docs-tree__folder--active {
  background: var(--ui-surface-subtle);
  border-left: var(--ui-border-width-strong) solid var(--ui-color-accent);
}

.docs-tree__chevron {
  flex: none;
  width: 0.875rem;
  height: 0.875rem;
  color: var(--ui-color-muted);
  transition: transform var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-tree__chevron--open {
  transform: rotate(90deg);
  color: var(--ui-color-text-on-light);
}

.docs-tree__folder-icon {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--ui-color-accent);
}

.docs-tree__folder-label {
  flex: 1 1 auto;
  min-width: 0;
}

.docs-tree__count {
  flex: none;
  color: var(--ui-color-muted);
}

.docs-tree__articles {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: var(--ui-space-1) 0 var(--ui-space-2) var(--ui-space-4);
  padding-left: var(--ui-space-3);
  border-left: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.docs-tree__article {
  position: relative;
  z-index: 1;
  display: block;
  padding: var(--ui-space-2) var(--ui-space-2);
  color: var(--ui-color-muted-strong);
  text-decoration: none;
  word-break: break-word;
  transition:
    color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-tree__article:hover {
  color: var(--ui-color-text-on-light);
}

.docs-tree__article--active {
  color: var(--ui-color-accent);
  background: var(--ui-surface-subtle);
  font-weight: 600;
}

.docs-tree__root:focus-visible,
.docs-tree__folder:focus-visible,
.docs-tree__article:focus-visible,
.docs-sidebar__mobile-toggle:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: -2px;
}

@media (max-width: 768px) {
  .docs-sidebar {
    position: static;
  }

  .docs-sidebar__mobile-toggle {
    display: flex;
  }

  .docs-sidebar__panel {
    display: none;
    min-height: 0;
    max-height: none;
    margin-top: var(--ui-space-2);
  }

  .docs-sidebar__panel--open {
    display: block;
  }
}
</style>
