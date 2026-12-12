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

//构造对应外层容器的路由或外链属性
const wrapperAttrs = computed<Record<string, unknown>>(() => {
  if (linkKind.value === 'internal') {
    return { to: props.item.to!.trim() }
  }
  if (linkKind.value === 'external') {
    return {
      href: props.item.href!.trim(),
      target: openInNewTab.value ? '_blank' : undefined,
      rel: openInNewTab.value ? 'noopener noreferrer' : undefined,
    }
  }
  return { 'aria-disabled': 'true' }
})
//通过动态组件复用同一份卡片内部模板，避免三种链接形态各写一遍重复结构
</script>

<template>
  <component
    :is="wrapperComponent"
    v-bind="wrapperAttrs"
    class="nav-card"
    :class="`nav-card--${linkKind}`"
  >
    <div class="nav-card__body">
      <div class="nav-card__top">
        <UiText level="meta" tag="span" class="nav-card__kind">
          {{ item.pinned ? `${kindLabel} · 置顶` : kindLabel }}
        </UiText>

        <UiTag
          v-if="item.badge"
          size="small"
          :type="item.badgeType ?? 'default'"
          class="nav-card__badge"
        >
          {{ item.badge }}
        </UiTag>
      </div>

      <h3 class="nav-card__title ui-type-item">
        {{ item.title }}
      </h3>

      <UiText level="support" tag="p" class="nav-card__desc">
        {{ item.description }}
      </UiText>
    </div>

    <div class="nav-card__footer">
      <UiText level="meta" tag="span" class="nav-card__dest">
        {{ destination }}
      </UiText>

      <span class="nav-card__action">
        <UiText level="meta" tag="span" class="nav-card__action-text">
          {{ actionLabel }}
        </UiText>

        <svg
          v-if="linkKind === 'internal'"
          class="nav-card__icon"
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
          class="nav-card__icon nav-card__icon--external"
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
          class="nav-card__icon nav-card__icon--muted"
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

<style scoped>
.nav-card {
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

.nav-card--internal:hover,
.nav-card--internal:focus-visible,
.nav-card--external:hover,
.nav-card--external:focus-visible {
  border-color: var(--ui-color-accent);
  transform: translateY(-2px);
  box-shadow: 0 10px 24px color-mix(in srgb, #000 8%, transparent);
}

:global([data-ui-theme='dark']) .nav-card--internal:hover,
:global([data-ui-theme='dark']) .nav-card--internal:focus-visible,
:global([data-ui-theme='dark']) .nav-card--external:hover,
:global([data-ui-theme='dark']) .nav-card--external:focus-visible {
  box-shadow: 0 12px 28px color-mix(in srgb, #000 36%, transparent);
}

.nav-card:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.nav-card--placeholder {
  border-style: dashed;
  background: var(--ui-surface-subtle);
  cursor: default;
}

.nav-card__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--ui-space-2);
  padding: var(--ui-space-4);
}

.nav-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-2);
}

.nav-card__kind {
  margin: 0;
  color: var(--ui-color-accent);
}

.nav-card--placeholder .nav-card__kind {
  color: var(--ui-color-muted);
}

.nav-card__badge {
  flex: none;
}

.nav-card__title {
  margin: 0;
  color: var(--ui-color-text-on-light);
  word-break: break-word;
  transition: color var(--ui-motion-fast) var(--ui-ease-standard);
}

.nav-card--placeholder .nav-card__title {
  color: var(--ui-color-muted-strong);
}

.nav-card--internal:hover .nav-card__title,
.nav-card--internal:focus-visible .nav-card__title,
.nav-card--external:hover .nav-card__title,
.nav-card--external:focus-visible .nav-card__title {
  color: var(--ui-color-accent);
}

.nav-card__desc {
  margin: 0;
  color: var(--ui-color-muted);
  word-break: break-word;
}

.nav-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-3);
  padding: var(--ui-space-3) var(--ui-space-4);
  background: var(--ui-surface-subtle);
  border-top: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.nav-card__dest {
  min-width: 0;
  margin: 0;
  color: var(--ui-color-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-card__action {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--ui-space-1);
  color: var(--ui-color-muted-strong);
}

.nav-card__action-text {
  margin: 0;
  color: inherit;
  transition: color var(--ui-motion-fast) var(--ui-ease-standard);
}

.nav-card__icon {
  flex: none;
  width: 0.95rem;
  height: 0.95rem;
  color: var(--ui-color-accent);
  transition: transform var(--ui-motion-base) var(--ui-ease-standard);
}

.nav-card__icon--muted {
  color: var(--ui-color-muted);
}

.nav-card--internal:hover .nav-card__action,
.nav-card--internal:focus-visible .nav-card__action,
.nav-card--external:hover .nav-card__action,
.nav-card--external:focus-visible .nav-card__action {
  color: var(--ui-color-text-on-light);
}

.nav-card--internal:hover .nav-card__icon,
.nav-card--internal:focus-visible .nav-card__icon {
  transform: translateX(3px);
}

.nav-card--external:hover .nav-card__icon--external,
.nav-card--external:focus-visible .nav-card__icon--external {
  transform: translate(2px, -2px);
}

@media (prefers-reduced-motion: reduce) {
  .nav-card,
  .nav-card__icon {
    transition: none;
    transform: none;
  }
}
</style>
