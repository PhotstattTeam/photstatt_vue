<script setup lang="ts">
//通用 403 无访问权限状态页面
//二期后端接口返回 403 时统一跳转本页。

import { useRouter } from 'vue-router'
import { UiButton, UiPage } from 'photstatt-ui'

import StateCharacterCard from '@/components/common/StateCharacterCard.vue'

//初始化路由实例
const router = useRouter()

//返回个人计划首页
function goHome(): void {
  void router.push('/')
}
</script>

<template>
  <UiPage class="forbidden-page-root">
    <div class="forbidden-page">
      <StateCharacterCard
        state="illegal_action"
        eyebrow="403 / ACCESS DENIED"
        title="暂无访问权限呢喵"
        description="当前账号不具备访问该页面的权限，请返回首页或切换具备相应权限的账号(///￣皿￣)○～"
      >
        <template #actions>
          <UiButton attr-type="button" type="primary" @click="goHome">返回个人计划</UiButton>
        </template>
      </StateCharacterCard>
    </div>
  </UiPage>
</template>

<style scoped>
.forbidden-page-root {
  display: flex;
  flex: 1;
  flex-direction: column;
  max-width: none;
  margin: 0;
  padding: 0;
}

.forbidden-page {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: min(44rem, 100%);
  margin: 0 auto;
  padding: var(--ui-space-6) var(--ui-space-5) var(--ui-space-8);
}

.forbidden-page :deep(.state-character) {
  width: 100%;
}
</style>
