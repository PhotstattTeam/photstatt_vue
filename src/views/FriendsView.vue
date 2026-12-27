<script setup lang="ts">
//友情链接展示页面：站点标准页头与友链卡片网格
//二期可直接注入后端友链数据源。

import { computed } from 'vue'
import { UiEmpty } from 'photstatt-ui'

import AppPage from '@/components/common/AppPage.vue'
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
  <AppPage
    eyebrow="PHOTSTATT / FRIEND LINKS"
    title="友情链接"
    description="下方是我们的友站，您可以点击卡片访问对应网站。"
    back-to="/"
  >
    <section
      v-if="orderedLinks.length > 0"
      class="grid grid-cols-4 gap-5 max-[1080px]:grid-cols-3 max-[780px]:grid-cols-2 max-[520px]:grid-cols-1"
      aria-label="友情链接列表"
    >
      <FriendLinkCard v-for="item in orderedLinks" :key="item.id" :item="item" />
    </section>

    <div v-else class="friends-empty rounded-ui border border-line bg-paper px-4 py-7">
      <UiEmpty description="暂未添加友情链接，可在配置文件中自由设定需要展示的站点。" />
    </div>
  </AppPage>
</template>
