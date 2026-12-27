<script setup lang="ts">
//认证页共享居中卡片外壳（供登录页与注册页复用）
//二期新增找回密码等公开认证页时继续复用本外壳与 overlay 插槽。

import { UiCard, UiPage, UiText, UiTitle } from 'photstatt-ui'

withDefaults(
  defineProps<{
    eyebrow?: string
    title: string
    description: string
  }>(),
  {
    eyebrow: 'PHOTSTATT / PHASE 1',
  },
)
</script>

<template>
  <UiPage class="m-0! flex max-w-none! flex-1 flex-col p-0!">
    <div class="flex flex-1 items-center justify-center px-4 py-6 max-[640px]:pt-4">
      <UiCard class="auth-card w-[min(28rem,100%)]!" size="large">
        <header class="flex flex-col gap-2">
          <UiText level="meta" tag="p" class="m-0 text-accent!">{{ eyebrow }}</UiText>
          <UiTitle level="page" tag="h1" class="m-0">{{ title }}</UiTitle>
          <UiText level="support" tag="p" class="m-0 text-muted!">
            {{ description }}
          </UiText>
        </header>

        <slot />

        <footer
          v-if="$slots.footer"
          class="mt-5 flex items-center justify-center gap-2 border-t border-line pt-4"
        >
          <slot name="footer" />
        </footer>
      </UiCard>
    </div>

    <slot name="overlay" />
  </UiPage>
</template>

<style scoped>
.auth-card :deep(.ui-form) {
  margin-top: var(--ui-space-5);
}
</style>
