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
  <UiPage class="m-0! flex max-w-none! flex-1 flex-col p-0!">
    <div
      class="forbidden-page mx-auto flex w-full max-w-[44rem] flex-1 items-center justify-center px-5 pt-6 pb-8"
    >
      <StateCharacterCard
        class="w-full"
        state="illegal_action"
        eyebrow="403 / ACCESS DENIED"
        title="暂无访问权限呢喵"
        title-tag="h1"
        description="当前账号不具备访问该页面的权限，请返回首页或切换具备相应权限的账号(///￣皿￣)○～"
      >
        <template #actions>
          <UiButton attr-type="button" type="primary" @click="goHome">返回个人计划</UiButton>
        </template>
      </StateCharacterCard>
    </div>
  </UiPage>
</template>
