<script setup lang="ts">
//文档中心左侧可折叠目录树与移动端折叠栏
//二期扩展多级目录时，可递归渲染子分类节点。

import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { UiText, useHoverFrame } from 'photstatt-ui'

import type { DocArticle, DocCategory, DocCategoryId } from '@/types/Docs'
import { sortDocArticles } from '@/utils/docs'

//声明目录树数据与当前选中状态入参
const props = withDefaults(
  defineProps<{
    categories: readonly DocCategory[]
    articles: readonly DocArticle[]
    activeCategoryId: DocCategoryId | null
    activeSlug: string
    expandedCategories: readonly DocCategoryId[]
    articlesSorted?: boolean
  }>(),
  {
    articlesSorted: false,
  },
)

//声明目录点击事件
const emit = defineEmits<{
  (e: 'select-root'): void
  (e: 'select-category', categoryId: DocCategoryId): void
}>()

//控制移动端目录抽屉展开态
const mobileOpen = ref(false)

//按分类动态分组并排序后的文章映射（调用方已排序时跳过重复排序）
const articlesByCategory = computed<Record<string, DocArticle[]>>(() => {
  const sorted = props.articlesSorted ? props.articles : sortDocArticles(props.articles)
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

//展开项、分类激活态、文章列表或路由变化后重测共享悬停框位置
watch(
  [
    () => props.expandedCategories.join(','),
    () => props.activeCategoryId,
    () => props.activeSlug,
    () => props.articles,
    mobileOpen,
  ],
  async () => {
    await nextTick()
    refresh()
  },
)
</script>

<template>
  <aside
    class="docs-sidebar sticky top-[calc(var(--ui-space-5)+3.5rem)] w-full self-start max-[768px]:static"
    aria-label="帮助文档目录"
  >
    <button
      type="button"
      class="docs-sidebar__mobile-toggle hidden w-full cursor-pointer items-center justify-between gap-3 rounded-ui border border-line bg-paper px-4 py-3 text-left text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring max-[768px]:flex"
      :aria-expanded="mobileOpen"
      aria-controls="docs-sidebar-panel"
      @click="mobileOpen = !mobileOpen"
    >
      <span class="flex min-w-0 flex-col gap-0.5">
        <UiText level="meta" tag="span" class="m-0 text-accent!">文档目录</UiText>
        <UiText level="support" tag="span" class="m-0 truncate text-ink!">
          {{ currentLocationLabel }}
        </UiText>
      </span>
      <svg
        class="size-4 flex-none text-muted transition-transform duration-120"
        :class="{ 'rotate-180': mobileOpen }"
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
      class="docs-sidebar__panel max-h-[calc(100vh-7.5rem)] min-h-[28rem] overflow-y-auto rounded-ui border border-line bg-paper p-4 max-[768px]:mt-2 max-[768px]:max-h-none max-[768px]:min-h-0"
      :class="mobileOpen ? 'docs-sidebar__panel--open max-[768px]:block' : 'max-[768px]:hidden'"
    >
      <nav
        ref="navRef"
        class="docs-tree relative flex flex-col gap-3"
        aria-label="文档分类目录"
        @pointerover="handlePointerOver"
        @pointerleave="handlePointerLeave"
        @focusin="handleFocusIn"
        @focusout="handleFocusOut"
      >
        <span class="ui-hover-frame" :style="frameStyle" aria-hidden="true" />

        <button
          type="button"
          class="docs-tree__root docs-tree__interactive relative z-[1] flex w-full cursor-pointer items-center gap-2 rounded-ui border border-line bg-subtle p-3 text-left text-ink transition-[background-color,border-color,color] duration-120 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
          :class="{ 'docs-tree__root--active border-accent! text-ink!': isRootActive }"
          :aria-current="isRootActive ? 'page' : undefined"
          @click="handleSelectRoot"
        >
          <svg
            class="size-[1.125rem] flex-none text-accent"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            aria-hidden="true"
          >
            <path d="M3 4.5C5.2 4.5 7.6 5.1 10 6.5C12.4 5.1 14.8 4.5 17 4.5V15.5C14.8 15.5 12.4 16.1 10 17.5C7.6 16.1 5.2 15.5 3 15.5V4.5Z" />
            <line x1="10" y1="6.5" x2="10" y2="17.5" />
          </svg>
          <span class="ui-type-item font-semibold">帮助文档</span>
        </button>

        <ul class="m-0 flex list-none flex-col gap-1 p-0">
          <li v-for="category in categories" :key="category.id">
            <button
              type="button"
              class="docs-tree__folder docs-tree__interactive relative z-[1] flex w-full cursor-pointer items-center gap-2 border border-transparent bg-transparent p-2 text-left text-muted-strong transition-[color,background-color,border-color] duration-120 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
              :class="{
                'border-l-4! border-l-accent! bg-subtle! text-ink!':
                  !activeSlug && activeCategoryId === category.id,
              }"
              :aria-current="!activeSlug && activeCategoryId === category.id ? 'page' : undefined"
              :aria-expanded="
                (articlesByCategory[category.id]?.length ?? 0) > 0
                  ? isExpanded(category.id)
                  : undefined
              "
              @click="handleSelectCategory(category.id)"
            >
              <svg
                class="size-[0.875rem] flex-none transition-transform duration-120"
                :class="isExpanded(category.id) ? 'rotate-90 text-ink' : 'text-muted'"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                aria-hidden="true"
              >
                <polyline points="6,3.5 10.5,8 6,12.5" />
              </svg>

              <svg
                class="size-4 flex-none text-accent"
                viewBox="0 0 18 18"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                aria-hidden="true"
              >
                <path d="M2.25 4.25H7.25L8.75 6H15.75V14H2.25V4.25Z" />
              </svg>

              <span class="ui-type-body min-w-0 flex-auto">{{ category.label }}</span>
              <span class="ui-type-meta flex-none text-muted">
                {{ articlesByCategory[category.id]?.length ?? 0 }}
              </span>
            </button>

            <ul
              v-if="isExpanded(category.id) && (articlesByCategory[category.id]?.length ?? 0) > 0"
              class="mt-1 mr-0 mb-2 ml-4 flex list-none flex-col gap-0.5 border-l border-line-soft p-0 pl-3"
            >
              <li
                v-for="article in articlesByCategory[category.id] ?? []"
                :key="article.slug"
              >
                <RouterLink
                  :to="{ name: 'docs-detail', params: { slug: article.slug } }"
                  class="docs-tree__article docs-tree__interactive ui-type-support relative z-[1] block break-words p-2 no-underline transition-[color,background-color] duration-120 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
                  :class="
                    activeSlug === article.slug
                      ? 'docs-tree__article--active bg-subtle font-semibold text-accent!'
                      : 'text-muted-strong! hover:text-ink!'
                  "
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
/*仅保留 hover-frame 颜色变量与 color-mix 根项激活背景*/
.docs-tree .ui-hover-frame {
  --ui-hover-frame-color: var(--ui-color-line-strong);
}

.docs-tree__root--active {
  background: color-mix(in srgb, var(--ui-color-accent) 12%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .docs-tree__root--active {
  background: color-mix(in srgb, var(--ui-color-accent) 18%, var(--ui-surface-subtle));
}
</style>
