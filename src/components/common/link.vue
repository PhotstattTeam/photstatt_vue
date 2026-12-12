<script setup lang="ts">
//通用超链接导航条组件
//二期补充导航、友链与 API 时，填写 to 或 href 即可。

import { RouterLink } from 'vue-router'

defineOptions({
  name: 'SiteLinks',
})

//定义底部站点链接配置项结构
export interface SiteLinkItem {
  key: string
  label: string
  to?: string
  href?: string
  external?: boolean
}

//定义站点底部链接清单
const LINK_ITEMS: readonly SiteLinkItem[] = [
  {
    key: 'guide',
    label: '使用指南',
    to: '/docs',
  },
  {
    key: 'navigation',
    label: '导航页面',
    to: '/navigation',
  },
  {
    key: 'friends',
    label: '友情链接',
    to: '/friends',
  },
  {
    key: 'api',
    label: 'API',
  },
  {
    key: 'github',
    label: 'GitHub 仓库',
    href: 'https://github.com/PhotstattTeam/photstatt_vue',
    external: true,
  },
]

//拦截占位超链接默认跳转，避免污染地址栏
function handlePlaceholderClick(event: MouseEvent, item: SiteLinkItem): void {
  if (!item.href) {
    event.preventDefault()
  }
}
</script>

<template>
  <nav class="site-links" aria-label="站点链接">
    <template v-for="item in LINK_ITEMS" :key="item.key">
      <RouterLink v-if="item.to" class="site-links__item ui-type-support" :to="item.to">
        {{ item.label }}
      </RouterLink>
      <a
        v-else
        class="site-links__item ui-type-support"
        :class="{ 'site-links__item--placeholder': !item.href }"
        :href="item.href ?? '#'"
        :target="item.href && item.external ? '_blank' : undefined"
        :rel="item.href && item.external ? 'noopener noreferrer' : undefined"
        :aria-disabled="!item.href ? 'true' : undefined"
        @click="handlePlaceholderClick($event, item)"
      >
        {{ item.label }}
      </a>
    </template>
  </nav>
</template>

<style scoped>
.site-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--ui-space-2) var(--ui-space-6);
}

.site-links__item {
  color: var(--ui-color-text-on-light);
  text-decoration: none;
  white-space: nowrap;
  transition: color var(--ui-motion-fast) var(--ui-ease-standard);
}

.site-links__item:hover {
  color: var(--ui-color-accent);
}

.site-links__item--placeholder {
  color: var(--ui-color-muted-strong);
  cursor: default;
}

.site-links__item--placeholder:hover {
  color: var(--ui-color-muted-strong);
}

.site-links__item:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}
</style>
