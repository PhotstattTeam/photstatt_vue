<script setup lang="ts">
//单篇 Markdown 帮助文档阅读器与导航
//二期接后端文档时保持渲染与权限标签不变。

import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { UiButton, UiDivider, UiTag, UiText, UiTitle } from 'photstatt-ui'

import { DOC_ASSETS } from '@/repositories/local-docs-repository'
import type { DocArticle } from '@/types/Docs'
import { countArticleWords, type AdjacentDocArticles } from '@/utils/docs'
import { renderMarkdown } from '@/utils/markdown'
import DocCoverArtwork from './DocCoverArtwork.vue'

//声明当前文档、分类、相邻篇、可选预渲染 HTML 与图片资源映射入参
const props = withDefaults(
  defineProps<{
    article: DocArticle
    categoryLabel: string
    adjacent: AdjacentDocArticles
    renderedHtml?: string
    assets?: Readonly<Record<string, string>>
  }>(),
  {
    renderedHtml: undefined,
    assets: () => DOC_ASSETS,
  },
)

//声明返回列表事件
const emit = defineEmits<{
  (e: 'back'): void
}>()

//派生正文字数、封面角标与净化后的 Markdown HTML
const wordCount = computed(() => countArticleWords(props.article))
const coverEyebrow = computed(() =>
  props.article.pinned ? `${props.categoryLabel} · 置顶` : props.categoryLabel,
)
const resolvedHtml = computed(
  () =>
    props.renderedHtml ??
    renderMarkdown(props.article.content, {
      sourcePath: props.article.sourcePath,
      assets: props.assets,
    }),
)
</script>

<template>
  <article class="doc-reader">
    <div class="doc-reader__toolbar">
      <UiButton attr-type="button" size="small" secondary @click="emit('back')">
        ← 返回文档列表
      </UiButton>

      <div class="doc-reader__tags">
        <UiTag size="small" type="info">{{ categoryLabel }}</UiTag>
        <UiTag v-if="article.visibility === 'admin'" size="small" type="warning">仅管理员</UiTag>
        <UiTag v-if="article.pinned" size="small" type="warning">置顶</UiTag>
      </div>
    </div>

    <header class="doc-reader__header">
      <UiTitle level="page" tag="h1" class="doc-reader__title">
        {{ article.title }}
      </UiTitle>

      <div class="doc-reader__meta">
        <span class="doc-reader__meta-item">
          <svg
            class="doc-reader__meta-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <rect x="2.25" y="3.25" width="11.5" height="10.5" />
            <line x1="2.25" y1="6.5" x2="13.75" y2="6.5" />
            <line x1="5.25" y1="1.75" x2="5.25" y2="4.25" />
            <line x1="10.75" y1="1.75" x2="10.75" y2="4.25" />
          </svg>
          <UiText level="meta" tag="span">发布于 {{ article.publishedAt }}</UiText>
        </span>

        <span class="doc-reader__meta-item">
          <svg
            class="doc-reader__meta-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <line x1="3" y1="3.5" x2="13" y2="3.5" />
            <line x1="8" y1="3.5" x2="8" y2="13" />
            <line x1="5.5" y1="13" x2="10.5" y2="13" />
          </svg>
          <UiText level="meta" tag="span">约 {{ wordCount }} 字</UiText>
        </span>
      </div>
    </header>

    <div class="doc-reader__banner">
      <DocCoverArtwork
        :variant="article.coverVariant"
        :title="article.title"
        :cover-image="article.coverImage"
        :eyebrow="coverEyebrow"
        banner
      />
    </div>

    <div class="doc-reader__markdown" v-html="resolvedHtml" />

    <UiDivider />

    <nav class="doc-reader__pager" aria-label="相邻文档导航">
      <RouterLink
        v-if="adjacent.prev"
        :to="`/docs/${adjacent.prev.slug}`"
        class="doc-reader__pager-link"
      >
        <UiText level="meta" tag="span" class="doc-reader__pager-label">← 上一篇</UiText>
        <UiText level="support" tag="span" class="doc-reader__pager-title">
          {{ adjacent.prev.title }}
        </UiText>
      </RouterLink>
      <div v-else class="doc-reader__pager-placeholder" aria-hidden="true" />

      <RouterLink
        v-if="adjacent.next"
        :to="`/docs/${adjacent.next.slug}`"
        class="doc-reader__pager-link doc-reader__pager-link--next"
      >
        <UiText level="meta" tag="span" class="doc-reader__pager-label">下一篇 →</UiText>
        <UiText level="support" tag="span" class="doc-reader__pager-title">
          {{ adjacent.next.title }}
        </UiText>
      </RouterLink>
    </nav>
  </article>
</template>

<style scoped>
.doc-reader {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-5);
  padding: var(--ui-space-6);
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
}

.doc-reader__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-3);
}

.doc-reader__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
}

.doc-reader__header {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-3);
}

.doc-reader__title {
  margin: 0;
  color: var(--ui-color-text-on-light);
  word-break: break-word;
}

.doc-reader__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2) var(--ui-space-5);
}

.doc-reader__meta-item {
  display: inline-flex;
  align-items: center;
  gap: var(--ui-space-1);
  color: var(--ui-color-muted);
}

.doc-reader__meta-icon {
  flex: none;
  width: 0.9rem;
  height: 0.9rem;
  color: var(--ui-color-accent);
}

.doc-reader__markdown {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-4);
  color: var(--ui-color-muted-strong);
  line-height: 1.8;
  word-break: break-word;
}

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
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.875em;
  background: var(--ui-surface-subtle);
  border: var(--ui-border-width) solid var(--ui-color-line-soft);
  border-radius: var(--ui-radius);
}

.doc-reader__markdown :deep(pre) {
  margin: 0;
  padding: var(--ui-space-4);
  color: var(--ui-color-text-on-light);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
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

.doc-reader__pager {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-space-3);
}

.doc-reader__pager-link {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  padding: var(--ui-space-3) var(--ui-space-4);
  color: inherit;
  text-decoration: none;
  background: var(--ui-surface-subtle);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  transition:
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.doc-reader__pager-link--next {
  text-align: right;
}

.doc-reader__pager-link:hover,
.doc-reader__pager-link:focus-visible {
  border-color: var(--ui-color-accent);
  background: var(--ui-surface-hover);
}

.doc-reader__pager-link:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.doc-reader__pager-label {
  margin: 0;
  color: var(--ui-color-accent);
}

.doc-reader__pager-title {
  margin: 0;
  color: var(--ui-color-text-on-light);
  word-break: break-word;
}

@media (max-width: 640px) {
  .doc-reader {
    padding: var(--ui-space-4);
  }

  .doc-reader__pager {
    grid-template-columns: 1fr;
  }

  .doc-reader__pager-link--next {
    text-align: left;
  }
}
</style>
