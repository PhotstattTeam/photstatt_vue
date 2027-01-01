<script setup lang="ts">
//通用超链接导航条组件
//二期补充导航、友链与 API 时，填写 to 或 href 即可。

import { computed } from 'vue'
import { RouterLink } from 'vue-router'

defineOptions({
  name: 'SiteLinks',
})

const props = withDefaults(
  defineProps<{
    hideProtected?: boolean
  }>(),
  {
    hideProtected: false,
  },
)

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

//未登录认证页隐藏受保护的站内链接，防止点击直接重定向丢弃用户未提交的表单
const visibleItems = computed(() =>
  props.hideProtected ? LINK_ITEMS.filter((item) => !item.to) : LINK_ITEMS,
)
</script>

<template>
  <nav
    class="site-links flex flex-wrap items-center justify-center gap-x-6 gap-y-2"
    aria-label="站点链接"
  >
    <template v-for="item in visibleItems" :key="item.key">
      <RouterLink
        v-if="item.to"
        class="ui-type-support whitespace-nowrap text-ink! no-underline transition-colors duration-120 hover:text-accent! focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        :to="item.to"
      >
        {{ item.label }}
      </RouterLink>
      <a
        v-else-if="item.href"
        class="ui-type-support whitespace-nowrap text-ink! no-underline transition-colors duration-120 hover:text-accent! focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        :href="item.href"
        :target="item.external ? '_blank' : undefined"
        :rel="item.external ? 'noopener noreferrer' : undefined"
      >
        {{ item.label }}
      </a>
      <span
        v-else
        class="ui-type-support cursor-default whitespace-nowrap text-muted-strong!"
      >
        {{ item.label }}
      </span>
    </template>
  </nav>
</template>
