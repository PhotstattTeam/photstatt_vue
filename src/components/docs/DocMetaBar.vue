<script setup lang="ts">
//帮助文档发布日期与字数元数据栏（供 DocCard 与 DocArticleReader 复用）
//二期扩展阅读时长或作者信息时集中在此追加。

import { UiText } from 'photstatt-ui'

withDefaults(
  defineProps<{
    publishedAt: string
    wordCount: number
    datePrefix?: string
    wordPrefix?: string
    relaxed?: boolean
  }>(),
  {
    datePrefix: '',
    wordPrefix: '',
    relaxed: false,
  },
)
</script>

<template>
  <div class="flex flex-wrap items-center gap-y-2" :class="relaxed ? 'gap-x-5' : 'gap-x-4'">
    <span class="inline-flex items-center gap-1 text-muted">
      <svg
        class="size-[0.9rem] flex-none text-accent"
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
      <UiText level="meta" tag="span" :class="relaxed ? '' : 'm-0 text-muted!'">
        {{ datePrefix ? `${datePrefix} ${publishedAt}` : publishedAt }}
      </UiText>
    </span>

    <span class="inline-flex items-center gap-1 text-muted">
      <svg
        class="size-[0.9rem] flex-none text-accent"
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
      <UiText level="meta" tag="span" :class="relaxed ? '' : 'm-0 text-muted!'">
        {{ wordPrefix ? `${wordPrefix} ${wordCount} 字` : `${wordCount} 字` }}
      </UiText>
    </span>
  </div>
</template>
