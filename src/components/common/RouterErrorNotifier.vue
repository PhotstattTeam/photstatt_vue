<script setup lang="ts">
//路由懒加载失败全局提示组件：挂载于 UiMessageProvider 内监听 router.onError 并给出可见反馈
//避免动态导入 JS 分块失败时静默卡在原页面无任何提示。

import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage } from 'photstatt-ui'

const router = useRouter()
const message = useMessage()
let removeErrorListener: (() => void) | null = null

onMounted(() => {
  removeErrorListener = router.onError(() => {
    message.error('页面资源加载失败，请检查网络或刷新页面')
  })
})

onBeforeUnmount(() => {
  removeErrorListener?.()
  removeErrorListener = null
})
//卸载时解除错误监听，防止重复注册造成多次弹窗
</script>

<template>
  <span class="hidden" aria-hidden="true" />
</template>
