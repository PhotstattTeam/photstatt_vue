<script setup lang="ts">
//单条友情链接居中竖排展示卡片
//二期接入友链可用性检测可在此扩展角标。

import { computed, ref, watch } from 'vue'
import { UiText } from 'photstatt-ui'

import type { FriendLinkItem, FriendLinkState } from '@/types/Friends'
import { isSafeFriendAvatar, resolveFriendLinkState } from '@/utils/friends'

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
  !avatarFailed.value && isSafeFriendAvatar(props.item.avatar) ? props.item.avatar!.trim() : '',
)

//根据友链状态动态选择外层标签
const wrapperComponent = computed(() => (linkState.value === 'active' ? 'a' : 'div'))

//构造外链跳转或占位禁用属性
const wrapperAttrs = computed<Record<string, unknown>>(() => {
  if (linkState.value === 'active') {
    return {
      href: props.item.href!.trim(),
      target: '_blank',
      rel: 'noopener noreferrer',
    }
  }
  return { 'aria-disabled': 'true' }
})
//外链统一附带 noopener 与 noreferrer，防止新窗口反向访问原页面
</script>

<template>
  <component
    :is="wrapperComponent"
    v-bind="wrapperAttrs"
    class="friend-card"
    :class="`friend-card--${linkState}`"
  >
    <div class="friend-card__media" aria-hidden="true">
      <img
        v-if="resolvedAvatar"
        class="friend-card__avatar"
        :src="resolvedAvatar"
        :alt="`${item.name} 图标`"
        loading="lazy"
        @error="avatarFailed = true"
      />
    </div>

    <h2 class="friend-card__name ui-type-item">{{ item.name }}</h2>

    <UiText v-if="item.description" level="support" tag="p" class="friend-card__desc">
      {{ item.description }}
    </UiText>
  </component>
</template>

<style scoped>
.friend-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  min-height: 15rem;
  padding: var(--ui-space-6) var(--ui-space-5);
  color: inherit;
  text-align: center;
  text-decoration: none;
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  box-shadow: 0 6px 20px color-mix(in srgb, #000 6%, transparent);
  transition:
    border-color var(--ui-motion-base) var(--ui-ease-standard),
    transform var(--ui-motion-base) var(--ui-ease-standard),
    box-shadow var(--ui-motion-base) var(--ui-ease-standard);
}

:global([data-ui-theme='dark']) .friend-card {
  box-shadow: 0 8px 24px color-mix(in srgb, #000 30%, transparent);
}

.friend-card--active:hover,
.friend-card--active:focus-visible {
  border-color: var(--ui-color-accent);
  transform: translateY(-3px);
  box-shadow: 0 12px 28px color-mix(in srgb, #000 10%, transparent);
}

:global([data-ui-theme='dark']) .friend-card--active:hover,
:global([data-ui-theme='dark']) .friend-card--active:focus-visible {
  box-shadow: 0 14px 32px color-mix(in srgb, #000 42%, transparent);
}

.friend-card:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.friend-card--placeholder {
  border-style: dashed;
  background: var(--ui-surface-subtle);
  box-shadow: none;
  cursor: default;
}

.friend-card__media {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 5rem;
  height: 5rem;
  margin-bottom: var(--ui-space-4);
}

.friend-card__avatar {
  display: block;
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: var(--ui-radius);
}

.friend-card__name {
  margin: 0;
  color: var(--ui-color-text-on-light);
  font-weight: 700;
  word-break: break-word;
  transition: color var(--ui-motion-fast) var(--ui-ease-standard);
}

.friend-card--active:hover .friend-card__name,
.friend-card--active:focus-visible .friend-card__name {
  color: var(--ui-color-accent);
}

.friend-card__desc {
  margin: var(--ui-space-2) 0 0;
  color: var(--ui-color-muted);
  line-height: 1.65;
  word-break: break-word;
}

@media (prefers-reduced-motion: reduce) {
  .friend-card {
    transition: none;
    transform: none;
  }
}
</style>
