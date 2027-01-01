<script setup lang="ts">
//单篇 Markdown 帮助文档阅读器与导航
//二期接后端文档时保持渲染与权限标签不变。

import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { UiButton, UiDivider, UiTag, UiText, UiTitle } from 'photstatt-ui'

import type { DocArticle } from '@/types/Docs'
import { countArticleWords, type AdjacentDocArticles } from '@/utils/docs'
import { sanitizeDocHtml } from '@/utils/markdown'
import { isSafeRootRelativePath } from '@/utils/url'
import DocCoverArtwork from './DocCoverArtwork.vue'
import DocMetaBar from './DocMetaBar.vue'

//声明当前文档、分类、相邻篇与预渲染 HTML 入参
const props = withDefaults(
  defineProps<{
    article: DocArticle
    categoryLabel: string
    adjacent: AdjacentDocArticles
    renderedHtml: string
    trustedHtml?: boolean
  }>(),
  {
    trustedHtml: false,
  },
)

//声明返回列表事件
const emit = defineEmits<{
  (e: 'back'): void
}>()

//初始化路由实例并派生正文字数、封面角标与安全 HTML（本地已净化结果跳过重复 DOMPurify 解析，外部直出 HTML 仍走统一净化）
const router = useRouter()
const markdownBodyRef = ref<HTMLElement | null>(null)
const wordCount = computed(() => countArticleWords(props.article))
const coverEyebrow = computed(() =>
  props.article.pinned ? `${props.categoryLabel} · 置顶` : props.categoryLabel,
)
const sanitizedHtml = computed(() =>
  props.trustedHtml ? props.renderedHtml : sanitizeDocHtml(props.renderedHtml),
)

//拦截正文内页内锚点与站内根路径链接，避免触发 SPA 整页重载
function handleMarkdownClick(event: MouseEvent): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return
  }

  const target = event.target
  const anchor = target instanceof Element ? target.closest('a') : null
  if (!anchor || anchor.hasAttribute('download')) return

  const linkTarget = anchor.getAttribute('target')?.trim() ?? ''
  if (linkTarget && linkTarget !== '_self') return

  const href = anchor.getAttribute('href')?.trim() ?? ''
  if (!href) return

  if (href.startsWith('#')) {
    event.preventDefault()
    const rawId = href.slice(1)
    let id = rawId
    try {
      id = decodeURIComponent(rawId)
    } catch {
      id = rawId
    }
    //仅允许滚动至文章正文容器内以 doc-heading- 开头的标题锚点，防止误滚向外部壳层节点
    if (!id || !id.startsWith('doc-heading-')) return
    const container = markdownBodyRef.value
    const element = document.getElementById(id)
    if (!element || !container || !container.contains(element)) return
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
    element.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
    return
  }

  if (isSafeRootRelativePath(href)) {
    event.preventDefault()
    void router.push(href)
  }
}
</script>

<template>
  <article
    class="doc-reader flex flex-col gap-5 rounded-ui border border-line bg-paper p-6 max-[640px]:p-4"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <UiButton attr-type="button" size="small" secondary @click="emit('back')">
        ← 返回文档列表
      </UiButton>

      <div class="doc-reader__tags flex flex-wrap items-center gap-2">
        <UiTag size="small" type="info">{{ categoryLabel }}</UiTag>
        <UiTag v-if="article.visibility === 'admin'" size="small" type="warning">仅管理员</UiTag>
        <UiTag v-if="article.pinned" size="small" type="warning">置顶</UiTag>
      </div>
    </div>

    <header class="flex flex-col gap-3">
      <UiTitle level="page" tag="h1" class="doc-reader__title m-0 break-words text-ink!">
        {{ article.title }}
      </UiTitle>

      <DocMetaBar
        :published-at="article.publishedAt"
        :word-count="wordCount"
        date-prefix="发布于"
        word-prefix="约"
        relaxed
      />
    </header>

    <div>
      <DocCoverArtwork
        :variant="article.coverVariant"
        :title="article.title"
        :cover-image="article.coverImage"
        :eyebrow="coverEyebrow"
        banner
      />
    </div>

    <div
      ref="markdownBodyRef"
      class="doc-reader__markdown flex flex-col gap-4 break-words leading-[1.8] text-muted-strong"
      v-html="sanitizedHtml"
      @click="handleMarkdownClick"
    />

    <UiDivider />

    <nav class="grid grid-cols-2 gap-3 max-[640px]:grid-cols-1" aria-label="相邻文档导航">
      <RouterLink
        v-if="adjacent.prev"
        :to="{ name: 'docs-detail', params: { slug: adjacent.prev.slug } }"
        class="doc-reader__pager-link flex flex-col gap-1 rounded-ui border border-line bg-subtle px-4 py-3 text-inherit no-underline transition-[border-color,background-color] duration-120 hover:border-accent hover:bg-hover focus-visible:border-accent focus-visible:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        <UiText level="meta" tag="span" class="m-0 text-accent!">← 上一篇</UiText>
        <UiText level="support" tag="span" class="m-0 break-words text-ink!">
          {{ adjacent.prev.title }}
        </UiText>
      </RouterLink>
      <div v-else aria-hidden="true" />

      <RouterLink
        v-if="adjacent.next"
        :to="{ name: 'docs-detail', params: { slug: adjacent.next.slug } }"
        class="doc-reader__pager-link flex flex-col gap-1 rounded-ui border border-line bg-subtle px-4 py-3 text-right text-inherit no-underline transition-[border-color,background-color] duration-120 hover:border-accent hover:bg-hover focus-visible:border-accent focus-visible:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-[640px]:text-left"
      >
        <UiText level="meta" tag="span" class="m-0 text-accent!">下一篇 →</UiText>
        <UiText level="support" tag="span" class="m-0 break-words text-ink!">
          {{ adjacent.next.title }}
        </UiText>
      </RouterLink>
    </nav>
  </article>
</template>

<style scoped>
/*v-html 渲染的 Markdown 正文排版必须通过 :deep() 定义*/
.doc-reader__markdown :deep(h1),
.doc-reader__markdown :deep(h2),
.doc-reader__markdown :deep(h3),
.doc-reader__markdown :deep(h4) {
  margin: var(--ui-space-2) 0 0;
  color: var(--ui-color-text-on-light);
  font-weight: 600;
  line-height: 1.35;
  scroll-margin-top: 5.5rem;
}

.doc-reader__markdown :deep(h1) {
  font-size: 1.5rem;
  padding-bottom: var(--ui-space-2);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line);
}

.doc-reader__markdown :deep(h2) {
  font-size: 1.25rem;
  padding-bottom: var(--ui-space-2);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.doc-reader__markdown :deep(h3) {
  font-size: 1.075rem;
}

.doc-reader__markdown :deep(h4) {
  font-size: 0.975rem;
}

.doc-reader__markdown :deep(p) {
  margin: 0;
}

.doc-reader__markdown :deep(ul),
.doc-reader__markdown :deep(ol) {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  margin: 0;
  padding-left: var(--ui-space-5);
}

.doc-reader__markdown :deep(li) {
  line-height: 1.75;
}

.doc-reader__markdown :deep(li::marker) {
  color: var(--ui-color-accent);
}

.doc-reader__markdown :deep(strong) {
  color: var(--ui-color-text-on-light);
  font-weight: 600;
}

.doc-reader__markdown :deep(a) {
  color: var(--ui-color-accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.doc-reader__markdown :deep(a:hover) {
  opacity: 0.85;
}

.doc-reader__markdown :deep(blockquote) {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  margin: 0;
  padding: var(--ui-space-4);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-left-width: var(--ui-border-width-strong);
  border-left-color: var(--ui-color-accent);
  border-radius: var(--ui-radius);
  background: color-mix(in srgb, var(--ui-color-accent) 7%, var(--ui-surface-subtle));
  color: var(--ui-color-muted-strong);
}

:global([data-ui-theme='dark']) .doc-reader__markdown :deep(blockquote) {
  background: color-mix(in srgb, var(--ui-color-accent) 14%, var(--ui-surface-subtle));
}

.doc-reader__markdown :deep(code) {
  padding: 0.125rem 0.375rem;
  color: var(--ui-color-text-on-light);
  font-family: var(--ui-font-mono);
  font-size: 0.875em;
  background: var(--ui-surface-subtle);
  border: var(--ui-border-width) solid var(--ui-color-line-soft);
  border-radius: var(--ui-radius);
}

.doc-reader__markdown :deep(pre) {
  margin: 0;
  padding: var(--ui-space-4);
  color: var(--ui-color-text-on-light);
  font-family: var(--ui-font-mono);
  font-size: 0.875rem;
  line-height: 1.65;
  background: var(--ui-surface-subtle);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  overflow-x: auto;
}

.doc-reader__markdown :deep(pre code) {
  padding: 0;
  background: transparent;
  border: none;
  font-size: inherit;
}

.doc-reader__markdown :deep(hr) {
  margin: var(--ui-space-2) 0;
  border: none;
  border-top: var(--ui-border-width) solid var(--ui-color-line);
}

.doc-reader__markdown :deep(.doc-table-scroll) {
  width: 100%;
  overflow-x: auto;
}

.doc-reader__markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.925rem;
}

.doc-reader__markdown :deep(th),
.doc-reader__markdown :deep(td) {
  padding: var(--ui-space-2) var(--ui-space-3);
  border: var(--ui-border-width) solid var(--ui-color-line);
  text-align: left;
}

.doc-reader__markdown :deep(th) {
  color: var(--ui-color-text-on-light);
  background: var(--ui-surface-subtle);
  font-weight: 600;
}

.doc-reader__markdown :deep(img),
.doc-reader__markdown :deep(.doc-md__img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: var(--ui-space-2) 0;
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  background: var(--ui-surface-subtle);
}
</style>
