<script setup lang="ts">
//友情链接展示页面：站点标准页头与友链卡片网格
//二期可直接注入后端友链数据源。

import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { UiEmpty, UiPage, UiText, UiTitle } from 'photstatt-ui'

import FriendLinkCard from '@/components/friends/FriendLinkCard.vue'
import { FRIEND_LINKS } from '@/content/friends/links'
import type { FriendLinkItem } from '@/types/Friends'
import { sortFriendLinks } from '@/utils/friends'

//支持外部或测试注入自定义友链列表
const props = withDefaults(
  defineProps<{
    links?: readonly FriendLinkItem[]
  }>(),
  {
    links: () => FRIEND_LINKS,
  },
)
//默认读取集中配置文件，单测与二期接口接入时可直接传入外部数组

//按置顶优先顺序排列待展示友链
const orderedLinks = computed(() => sortFriendLinks(props.links))
</script>

<template>
  <UiPage class="friends-page-root">
    <div class="friends-page">
      <header class="friends-header">
        <div class="friends-header__intro">
          <UiText level="meta" tag="p" class="friends-eyebrow">PHOTSTATT / FRIEND LINKS</UiText>
          <UiTitle level="display" tag="h1" class="friends-title">友情链接</UiTitle>
          <UiText level="support" tag="p" class="friends-subtitle">
            下方是我们的友站，您可以点击卡片访问对应网站。
          </UiText>
        </div>

        <div class="friends-header__actions">
          <RouterLink class="friends-back ui-type-meta" to="/">← 返回个人计划</RouterLink>
        </div>
      </header>

      <section v-if="orderedLinks.length > 0" class="friends-grid" aria-label="友情链接列表">
        <FriendLinkCard v-for="item in orderedLinks" :key="item.id" :item="item" />
      </section>

      <div v-else class="friends-empty">
        <UiEmpty description="暂未添加友情链接，可在配置文件中自由设定需要展示的站点。" />
      </div>
    </div>
  </UiPage>
</template>

<style scoped>
.friends-page-root {
  max-width: none;
  margin: 0;
  padding: 0;
}

.friends-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-6);
  width: min(64rem, 100%);
  margin: 0 auto;
  padding: var(--ui-space-6) var(--ui-space-5) var(--ui-space-8);
}

.friends-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--ui-space-4);
}

.friends-header__intro {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  min-width: 0;
}

.friends-eyebrow {
  margin: 0;
  color: var(--ui-color-accent);
}

.friends-title {
  margin: 0;
}

.friends-subtitle {
  margin: 0;
  color: var(--ui-color-muted);
}

.friends-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-3);
}

.friends-back {
  display: inline-flex;
  align-items: center;
  padding: var(--ui-space-2) var(--ui-space-3);
  color: var(--ui-color-accent);
  text-decoration: none;
  border: var(--ui-border-width) solid var(--ui-color-line);
  background: var(--ui-surface-subtle);
  transition:
    border-color var(--ui-motion-base) var(--ui-ease-standard),
    background-color var(--ui-motion-base) var(--ui-ease-standard);
}

.friends-back:hover,
.friends-back:focus-visible {
  border-color: var(--ui-color-accent);
  background: var(--ui-surface-hover);
  text-decoration: underline;
}

.friends-back:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.friends-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-space-5);
}

.friends-empty {
  padding: var(--ui-space-7) var(--ui-space-4);
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
}

@media (max-width: 1080px) {
  .friends-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 780px) {
  .friends-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .friends-page {
    padding: var(--ui-space-5) var(--ui-space-4) var(--ui-space-7);
  }
}

@media (max-width: 520px) {
  .friends-grid {
    grid-template-columns: 1fr;
  }
}
</style>
