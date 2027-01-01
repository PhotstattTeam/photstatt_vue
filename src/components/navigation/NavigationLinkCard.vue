<script setup lang="ts">
//单条导航链接展示卡片组件
//二期可按需扩展自定义图标插槽。

import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { UiTag, UiText } from 'photstatt-ui'

import {
  NAVIGATION_LINK_KIND_LABELS,
  type NavigationLinkItem,
  type NavigationLinkKind,
} from '@/types/Navigation'
import { formatNavigationDestination, resolveNavigationLinkKind } from '@/utils/navigation'
import { resolveAppAssetPath } from '@/utils/url'

//声明单条导航数据入参
const props = defineProps<{
  item: NavigationLinkItem
}>()

//派生链接展示形态与底部目标文案
const linkKind = computed<NavigationLinkKind>(() => resolveNavigationLinkKind(props.item))
const kindLabel = computed(() => NAVIGATION_LINK_KIND_LABELS[linkKind.value])
const destination = computed(() => formatNavigationDestination(props.item))
const openInNewTab = computed(() => linkKind.value === 'external' && props.item.external !== false)

//派生卡片右下角操作引导文案
const actionLabel = computed(() => {
  if (linkKind.value === 'internal') return '进入页面'
  if (linkKind.value === 'external') return '打开外链'
  return '即将上线'
})

//根据链接形态动态选择外层容器标签
const wrapperComponent = computed(() => {
  if (linkKind.value === 'internal') return RouterLink
  if (linkKind.value === 'external') return 'a'
  return 'div'
})

//构造对应外层容器的路由或外链属性（站内根路径外链自动拼接 BASE_URL；占位 div 不滥用 aria-disabled）
const wrapperAttrs = computed<Record<string, unknown>>(() => {
  if (linkKind.value === 'internal') {
    return { to: props.item.to!.trim() }
  }
  if (linkKind.value === 'external') {
    return {
      href: resolveAppAssetPath(props.item.href!.trim()),
      target: openInNewTab.value ? '_blank' : undefined,
      rel: openInNewTab.value ? 'noopener noreferrer' : undefined,
    }
  }
  return {}
})
//通过动态组件复用同一份卡片内部模板，避免三种链接形态各写一遍重复结构
</script>

<template>
  <component
    :is="wrapperComponent"
    v-bind="wrapperAttrs"
    class="nav-card group flex min-w-0 flex-col overflow-hidden rounded-ui border border-line bg-paper text-inherit no-underline transition-[border-color,transform,box-shadow] duration-180 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring motion-reduce:transform-none motion-reduce:transition-none"
    :class="[
      `nav-card--${linkKind}`,
      linkKind === 'placeholder'
        ? 'cursor-default border-dashed bg-subtle'
        : 'hover:-translate-y-0.5 hover:border-accent hover:shadow-[0_10px_24px_rgb(0_0_0/0.08)] focus-visible:-translate-y-0.5 focus-visible:border-accent focus-visible:shadow-[0_10px_24px_rgb(0_0_0/0.08)] dark:hover:shadow-[0_12px_28px_rgb(0_0_0/0.36)] dark:focus-visible:shadow-[0_12px_28px_rgb(0_0_0/0.36)]',
    ]"
  >
    <div class="flex flex-auto flex-col gap-2 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <UiText
          level="meta"
          tag="span"
          class="m-0"
          :class="linkKind === 'placeholder' ? 'text-muted!' : 'text-accent!'"
        >
          {{ item.pinned ? `${kindLabel} · 置顶` : kindLabel }}
        </UiText>

        <UiTag
          v-if="item.badge"
          size="small"
          :type="item.badgeType ?? 'default'"
          class="flex-none"
        >
          {{ item.badge }}
        </UiTag>
      </div>

      <h2
        class="ui-type-item m-0 break-words transition-colors duration-120"
        :class="
          linkKind === 'placeholder'
            ? 'text-muted-strong'
            : 'text-ink group-hover:text-accent group-focus-visible:text-accent'
        "
      >
        {{ item.title }}
      </h2>

      <UiText level="support" tag="p" class="m-0 break-words text-muted!">
        {{ item.description }}
      </UiText>
    </div>

    <div
      class="flex items-center justify-between gap-3 border-t border-line-soft bg-subtle px-4 py-3"
    >
      <UiText level="meta" tag="span" class="m-0 min-w-0 truncate text-muted!">
        {{ destination }}
      </UiText>

      <span
        class="inline-flex flex-none items-center gap-1 text-muted-strong"
        :class="
          linkKind !== 'placeholder'
            ? 'group-hover:text-ink group-focus-visible:text-ink'
            : ''
        "
      >
        <UiText
          v-if="linkKind === 'placeholder'"
          level="meta"
          tag="span"
          class="m-0 text-inherit! transition-colors duration-120"
        >
          {{ actionLabel }}
        </UiText>

        <svg
          v-if="linkKind === 'internal'"
          class="size-[0.95rem] flex-none text-muted transition-[transform,color] duration-180 group-hover:translate-x-[3px] group-hover:text-accent group-focus-visible:translate-x-[3px] group-focus-visible:text-accent motion-reduce:transform-none motion-reduce:transition-none"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          aria-hidden="true"
        >
          <line x1="2.5" y1="8" x2="12.5" y2="8" />
          <polyline points="8.75,4.25 12.5,8 8.75,11.75" />
        </svg>

        <svg
          v-else-if="linkKind === 'external'"
          class="size-[0.95rem] flex-none text-accent transition-transform duration-180 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-focus-visible:translate-x-0.5 group-focus-visible:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          aria-hidden="true"
        >
          <line x1="4.25" y1="11.75" x2="11.75" y2="4.25" />
          <polyline points="6.25,4.25 11.75,4.25 11.75,9.75" />
        </svg>

        <svg
          v-else
          class="size-[0.95rem] flex-none text-muted"
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <circle cx="4" cy="8" r="1.2" />
          <circle cx="8" cy="8" r="1.2" />
          <circle cx="12" cy="8" r="1.2" />
        </svg>
      </span>
    </div>
  </component>
</template>
