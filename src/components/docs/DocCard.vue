<script setup lang="ts">
//大图标形态的单篇帮助文档陈列卡片
//二期扩展更多权限等级时补充标签映射。

import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { UiTag, UiText } from 'photstatt-ui'

import type { DocArticle } from '@/types/Docs'
import { countArticleWords } from '@/utils/docs'
import DocCoverArtwork from './DocCoverArtwork.vue'
import DocMetaBar from './DocMetaBar.vue'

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
  <RouterLink
    :to="{ name: 'docs-detail', params: { slug: article.slug } }"
    class="doc-card group flex min-w-0 flex-col overflow-hidden rounded-ui border border-line bg-paper text-inherit no-underline transition-[border-color,transform,box-shadow] duration-180 hover:-translate-y-0.5 hover:border-accent hover:shadow-[0_10px_24px_rgb(0_0_0/0.08)] focus-visible:-translate-y-0.5 focus-visible:border-accent focus-visible:shadow-[0_10px_24px_rgb(0_0_0/0.08)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring dark:hover:shadow-[0_12px_28px_rgb(0_0_0/0.36)] dark:focus-visible:shadow-[0_12px_28px_rgb(0_0_0/0.36)] motion-reduce:transform-none motion-reduce:transition-none"
  >
    <div class="doc-card__cover flex-none">
      <DocCoverArtwork
        :variant="article.coverVariant"
        :title="article.title"
        :cover-image="article.coverImage"
        :eyebrow="coverEyebrow"
      />
    </div>

    <div class="flex flex-auto flex-col gap-3 p-4">
      <div class="flex flex-wrap items-center gap-2">
        <h2
          class="ui-type-item m-0 break-words text-ink transition-colors duration-120 group-hover:text-accent group-focus-visible:text-accent"
        >
          {{ article.title }}
        </h2>
        <UiTag v-if="isAdminOnly" size="small" type="warning" class="flex-none">
          仅管理员
        </UiTag>
      </div>

      <DocMetaBar class="mt-auto" :published-at="article.publishedAt" :word-count="wordCount" />
    </div>

    <div
      class="flex items-center justify-between gap-2 border-t border-line-soft bg-subtle px-4 py-3"
    >
      <UiText
        level="support"
        tag="span"
        class="m-0 text-muted-strong! transition-colors duration-120 group-hover:text-ink! group-focus-visible:text-ink!"
      >
        阅读文档
      </UiText>
      <svg
        class="size-4 flex-none text-accent transition-transform duration-180 group-hover:translate-x-[3px] group-focus-visible:translate-x-[3px] motion-reduce:transform-none motion-reduce:transition-none"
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
.doc-card:hover .doc-card__cover :deep(.doc-cover__svg),
.doc-card:focus-visible .doc-card__cover :deep(.doc-cover__svg) {
  transform: scale(1.03);
}

@media (prefers-reduced-motion: reduce) {
  .doc-card:hover .doc-card__cover :deep(.doc-cover__svg),
  .doc-card:focus-visible .doc-card__cover :deep(.doc-cover__svg) {
    transform: none;
  }
}
</style>
