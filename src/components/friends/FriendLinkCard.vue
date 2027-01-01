<script setup lang="ts">
//单条友情链接居中竖排展示卡片
//二期接入友链可用性检测可在此扩展角标。

import { computed, ref, watch } from 'vue'
import { UiText } from 'photstatt-ui'

import type { FriendLinkItem, FriendLinkState } from '@/types/Friends'
import { isSafeFriendAvatar, resolveFriendLinkState } from '@/utils/friends'
import { resolveAppAssetPath } from '@/utils/url'

//声明单条友链数据入参
const props = defineProps<{
  item: FriendLinkItem
}>()

//维护站点图标加载失败状态
const avatarFailed = ref(false)

//切换图标地址时重置加载失败标记
watch(
  () => props.item.avatar,
  () => {
    avatarFailed.value = false
  },
)
//外链图标加载失败后自动隐藏破损图像，保持卡片版面整洁

//派生友链展示状态与有效图标地址
const linkState = computed<FriendLinkState>(() => resolveFriendLinkState(props.item))
const resolvedAvatar = computed(() =>
  !avatarFailed.value && isSafeFriendAvatar(props.item.avatar)
    ? resolveAppAssetPath(props.item.avatar!.trim())
    : '',
)
const fallbackMonogram = computed(() => {
  const trimmed = props.item.name.trim()
  return trimmed ? ([...trimmed][0]?.toUpperCase() ?? '?') : '?'
})

//根据友链状态动态选择外层标签
const wrapperComponent = computed(() => (linkState.value === 'active' ? 'a' : 'div'))

//构造外链跳转或占位属性（占位非交互 div 不设置 aria-disabled）
const wrapperAttrs = computed<Record<string, unknown>>(() => {
  if (linkState.value === 'active') {
    return {
      href: props.item.href!.trim(),
      target: '_blank',
      rel: 'noopener noreferrer',
    }
  }
  return {}
})
//外链统一附带 noopener 与 noreferrer，防止新窗口反向访问原页面
</script>

<template>
  <component
    :is="wrapperComponent"
    v-bind="wrapperAttrs"
    class="friend-card group flex min-h-60 min-w-0 flex-col items-center rounded-ui border border-line px-5 py-6 text-center text-inherit no-underline transition-[border-color,transform,box-shadow] duration-180 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring motion-reduce:transform-none motion-reduce:transition-none"
    :class="[
      `friend-card--${linkState}`,
      linkState === 'active'
        ? 'bg-paper shadow-[0_6px_20px_rgb(0_0_0/0.06)] hover:-translate-y-[3px] hover:border-accent hover:shadow-[0_12px_28px_rgb(0_0_0/0.1)] focus-visible:-translate-y-[3px] focus-visible:border-accent focus-visible:shadow-[0_12px_28px_rgb(0_0_0/0.1)] dark:shadow-[0_8px_24px_rgb(0_0_0/0.3)] dark:hover:shadow-[0_14px_32px_rgb(0_0_0/0.42)] dark:focus-visible:shadow-[0_14px_32px_rgb(0_0_0/0.42)]'
        : 'cursor-default border-dashed bg-subtle shadow-none',
    ]"
  >
    <div class="mb-4 flex h-12 w-full max-w-44 flex-none items-center justify-center" aria-hidden="true">
      <img
        v-if="resolvedAvatar"
        class="friend-card__avatar block max-h-12 w-auto max-w-full rounded-ui object-contain"
        :src="resolvedAvatar"
        alt=""
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="avatarFailed = true"
      />
      <span
        v-else
        class="friend-card__fallback ui-type-section flex size-12 items-center justify-center rounded-ui border border-line bg-subtle font-bold text-accent"
      >
        {{ fallbackMonogram }}
      </span>
    </div>

    <h2
      class="friend-card__name ui-type-item m-0 break-words font-bold text-ink transition-colors duration-120"
      :class="
        linkState === 'active' ? 'group-hover:text-accent group-focus-visible:text-accent' : ''
      "
    >
      {{ item.name }}
    </h2>

    <UiText
      v-if="item.description"
      level="support"
      tag="p"
      class="friend-card__desc mt-2 mb-0 break-words leading-[1.65] text-muted!"
    >
      {{ item.description }}
    </UiText>
  </component>
</template>
