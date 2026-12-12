<script setup lang="ts">
//大图标形态的单篇帮助文档陈列卡片
//二期扩展更多权限等级时补充标签映射。

import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { UiTag, UiText } from 'photstatt-ui'

import type { DocArticle } from '@/types/Docs'
import { countArticleWords } from '@/utils/docs'
import DocCoverArtwork from './DocCoverArtwork.vue'

//声明卡片文章与分类文案入参
const props = defineProps<{
  article: DocArticle
  categoryLabel: string
}>()

//自动计算正文总字数与权限标识
const wordCount = computed(() => countArticleWords(props.article))
const isAdminOnly = computed(() => props.article.visibility === 'admin')

//生成封面左上角技术角标文案
const coverEyebrow = computed(() =>
  props.article.pinned ? `${props.categoryLabel} · 置顶` : props.categoryLabel,
)
</script>

<template>
  <RouterLink :to="`/docs/${article.slug}`" class="doc-card">
    <div class="doc-card__cover">
      <DocCoverArtwork
        :variant="article.coverVariant"
        :title="article.title"
        :cover-image="article.coverImage"
        :eyebrow="coverEyebrow"
      />
    </div>

    <div class="doc-card__body">
      <div class="doc-card__title-row">
        <h3 class="doc-card__title ui-type-item">
          {{ article.title }}
        </h3>
        <UiTag v-if="isAdminOnly" size="small" type="warning" class="doc-card__admin-tag">
          仅管理员
        </UiTag>
      </div>

      <div class="doc-card__meta">
        <span class="doc-card__meta-item">
          <svg
            class="doc-card__meta-icon"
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
          <UiText level="meta" tag="span" class="doc-card__meta-text">
            {{ article.publishedAt }}
          </UiText>
        </span>

        <span class="doc-card__meta-item">
          <svg
            class="doc-card__meta-icon"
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
          <UiText level="meta" tag="span" class="doc-card__meta-text">
            {{ wordCount }} 字
          </UiText>
        </span>
      </div>
    </div>

    <div class="doc-card__footer">
      <UiText level="support" tag="span" class="doc-card__action">阅读文档</UiText>
      <svg
        class="doc-card__arrow"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        aria-hidden="true"
      >
        <line x1="2.5" y1="8" x2="12.5" y2="8" />
        <polyline points="8.75,4.25 12.5,8 8.75,11.75" />
      </svg>
    </div>
  </RouterLink>
</template>

<style scoped>
.doc-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  color: inherit;
  text-decoration: none;
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  overflow: hidden;
  transition:
    border-color var(--ui-motion-base) var(--ui-ease-standard),
    transform var(--ui-motion-base) var(--ui-ease-standard),
    box-shadow var(--ui-motion-base) var(--ui-ease-standard);
}

.doc-card:hover,
.doc-card:focus-visible {
  border-color: var(--ui-color-accent);
  transform: translateY(-2px);
  box-shadow: 0 10px 24px color-mix(in srgb, #000 8%, transparent);
}

:global([data-ui-theme='dark']) .doc-card:hover,
:global([data-ui-theme='dark']) .doc-card:focus-visible {
  box-shadow: 0 12px 28px color-mix(in srgb, #000 36%, transparent);
}

.doc-card:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.doc-card__cover {
  flex: none;
}

.doc-card:hover .doc-card__cover :deep(.doc-cover__svg),
.doc-card:focus-visible .doc-card__cover :deep(.doc-cover__svg) {
  transform: scale(1.03);
}

.doc-card__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--ui-space-3);
  padding: var(--ui-space-4);
}

.doc-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
}

.doc-card__title {
  margin: 0;
  color: var(--ui-color-text-on-light);
  word-break: break-word;
  transition: color var(--ui-motion-fast) var(--ui-ease-standard);
}

.doc-card__admin-tag {
  flex: none;
}

.doc-card:hover .doc-card__title,
.doc-card:focus-visible .doc-card__title {
  color: var(--ui-color-accent);
}

.doc-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2) var(--ui-space-4);
  margin-top: auto;
}

.doc-card__meta-item {
  display: inline-flex;
  align-items: center;
  gap: var(--ui-space-1);
  color: var(--ui-color-muted);
}

.doc-card__meta-icon {
  flex: none;
  width: 0.9rem;
  height: 0.9rem;
  color: var(--ui-color-accent);
}

.doc-card__meta-text {
  margin: 0;
  color: var(--ui-color-muted);
}

.doc-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-2);
  padding: var(--ui-space-3) var(--ui-space-4);
  border-top: var(--ui-border-width) solid var(--ui-color-line-soft);
  background: var(--ui-surface-subtle);
}

.doc-card__action {
  margin: 0;
  color: var(--ui-color-muted-strong);
  transition: color var(--ui-motion-fast) var(--ui-ease-standard);
}

.doc-card__arrow {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--ui-color-accent);
  transition: transform var(--ui-motion-base) var(--ui-ease-standard);
}

.doc-card:hover .doc-card__action,
.doc-card:focus-visible .doc-card__action {
  color: var(--ui-color-text-on-light);
}

.doc-card:hover .doc-card__arrow,
.doc-card:focus-visible .doc-card__arrow {
  transform: translateX(3px);
}
</style>
