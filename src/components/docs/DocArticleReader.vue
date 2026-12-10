<script setup lang="ts">
//单篇帮助文档正文阅读器与相邻篇导航
//二期新增目录大纲时，可在此接入 UiAnchor。

import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { UiButton, UiDivider, UiTag, UiText, UiTitle } from 'photstatt-ui'

import type { DocArticle } from '@/types/Docs'
import { countArticleWords, type AdjacentDocArticles } from '@/utils/docs'
import DocCoverArtwork from './DocCoverArtwork.vue'

//声明当前文档、分类与相邻篇入参
const props = defineProps<{
  article: DocArticle
  categoryLabel: string
  adjacent: AdjacentDocArticles
}>()

//声明返回列表事件
const emit = defineEmits<{
  (e: 'back'): void
}>()

//派生正文字数与封面角标
const wordCount = computed(() => countArticleWords(props.article))
const coverEyebrow = computed(() =>
  props.article.pinned ? `${props.categoryLabel} · 置顶` : props.categoryLabel,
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

    <div class="doc-reader__blocks">
      <template v-for="(block, index) in article.blocks" :key="index">
        <UiTitle v-if="block.type === 'heading'" level="section" tag="h2" class="doc-reader__heading">
          {{ block.text }}
        </UiTitle>

        <UiText v-else-if="block.type === 'paragraph'" level="body" tag="p" class="doc-reader__p">
          {{ block.text }}
        </UiText>

        <ul v-else-if="block.type === 'list'" class="doc-reader__list">
          <li v-for="(item, itemIndex) in block.items" :key="itemIndex" class="doc-reader__li">
            <UiText level="body" tag="span">{{ item }}</UiText>
          </li>
        </ul>

        <section
          v-else-if="block.type === 'callout'"
          class="doc-reader__callout"
          :class="`doc-reader__callout--${block.tone}`"
        >
          <UiText level="support" tag="p" class="doc-reader__callout-title">
            {{ block.title }}
          </UiText>
          <UiText level="body" tag="p" class="doc-reader__callout-text">
            {{ block.text }}
          </UiText>
        </section>

        <div v-else-if="block.type === 'code'" class="doc-reader__code-wrap">
          <UiText v-if="block.label" level="meta" tag="p" class="doc-reader__code-label">
            {{ block.label }}
          </UiText>
          <pre class="doc-reader__code"><code>{{ block.content }}</code></pre>
        </div>
      </template>
    </div>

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

.doc-reader__blocks {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-4);
}

.doc-reader__heading {
  margin: var(--ui-space-2) 0 0;
  padding-bottom: var(--ui-space-2);
  color: var(--ui-color-text-on-light);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.doc-reader__p {
  margin: 0;
  color: var(--ui-color-muted-strong);
  line-height: 1.8;
}

.doc-reader__list {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  margin: 0;
  padding-left: var(--ui-space-5);
  color: var(--ui-color-muted-strong);
}

.doc-reader__li {
  line-height: 1.75;
}

.doc-reader__li::marker {
  color: var(--ui-color-accent);
}

.doc-reader__callout {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  padding: var(--ui-space-4);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-left-width: var(--ui-border-width-strong);
  border-radius: var(--ui-radius);
  background: var(--ui-surface-subtle);
}

.doc-reader__callout--info {
  border-left-color: var(--ui-color-accent);
  background: color-mix(in srgb, var(--ui-color-accent) 7%, var(--ui-surface-subtle));
}

.doc-reader__callout--warning {
  border-left-color: var(--ui-color-danger);
  background: color-mix(in srgb, var(--ui-color-danger) 8%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .doc-reader__callout--info {
  background: color-mix(in srgb, var(--ui-color-accent) 14%, var(--ui-surface-subtle));
}

:global([data-ui-theme='dark']) .doc-reader__callout--warning {
  background: color-mix(in srgb, var(--ui-color-danger) 14%, var(--ui-surface-subtle));
}

.doc-reader__callout-title {
  margin: 0;
  color: var(--ui-color-text-on-light);
  font-weight: 600;
}

.doc-reader__callout-text {
  margin: 0;
  color: var(--ui-color-muted-strong);
  line-height: 1.75;
}

.doc-reader__code-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
}

.doc-reader__code-label {
  margin: 0;
  color: var(--ui-color-muted);
}

.doc-reader__code {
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
