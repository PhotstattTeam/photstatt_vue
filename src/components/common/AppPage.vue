<script setup lang="ts">
//标准应用页面壳层与统一页头（eyebrow / 主标题 / 说明 / 返回链接或操作插槽）
//供个人计划、统计、导航与友链页共用，保持全站页头排版与最大宽度一致。

import { RouterLink } from 'vue-router'
import { UiPage, UiText, UiTitle } from 'photstatt-ui'

withDefaults(
  defineProps<{
    eyebrow: string
    title: string
    description?: string
    backTo?: string
    backLabel?: string
  }>(),
  {
    description: undefined,
    backTo: undefined,
    backLabel: '← 返回个人计划',
  },
)
</script>

<template>
  <UiPage class="m-0! max-w-none! p-0!">
    <div
      class="mx-auto flex w-full max-w-5xl flex-col gap-6 px-5 pt-6 pb-8 max-[640px]:px-4 max-[640px]:pt-5 max-[640px]:pb-7"
    >
      <header class="flex flex-wrap items-end justify-between gap-4">
        <div class="flex min-w-0 flex-col gap-2">
          <UiText level="meta" tag="p" class="app-page__eyebrow m-0 text-accent!">
            {{ eyebrow }}
          </UiText>
          <UiTitle level="display" tag="h1" class="app-page__title m-0">
            {{ title }}
          </UiTitle>
          <UiText
            v-if="$slots.description || description"
            level="support"
            tag="p"
            class="app-page__description m-0 text-muted!"
          >
            <slot name="description">{{ description }}</slot>
          </UiText>
        </div>

        <div v-if="$slots.actions || backTo" class="flex flex-wrap items-center gap-3">
          <slot name="actions">
            <RouterLink
              v-if="backTo"
              class="app-page__back ui-type-meta inline-flex items-center border border-line bg-subtle px-3 py-2 text-accent! no-underline transition-[border-color,background-color] duration-180 hover:border-accent hover:bg-hover hover:underline focus-visible:border-accent focus-visible:bg-hover focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              :to="backTo"
            >
              {{ backLabel }}
            </RouterLink>
          </slot>
        </div>
      </header>

      <slot />
    </div>
  </UiPage>
</template>
