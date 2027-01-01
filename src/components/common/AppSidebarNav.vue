<script setup lang="ts">
//侧边栏应用菜单导航组件：独立承载 useHoverFrame 以确保随侧边栏挂载与卸载重新绑定尺寸监听
//解决从无侧边栏认证页冷启动登录后 ResizeObserver 与 resize 监听永久缺失的问题。

import { nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useHoverFrame } from 'photstatt-ui'

//绑定路由与共享悬停框容器
const route = useRoute()
const navRef = ref<HTMLElement | null>(null)
const {
  frameStyle,
  handlePointerOver,
  handlePointerLeave,
  handleFocusIn,
  handleFocusOut,
  refresh,
} = useHoverFrame({
  container: navRef,
  itemSelector: '.app-nav__link',
})

//路由切换后重测悬停框位置保持激活指示器平滑跟随
watch(
  () => route.path,
  async () => {
    await nextTick()
    refresh()
  },
  { immediate: true },
)
//子组件位于 App.vue 的 v-if="showSidebar" 内，挂载时 navRef 必为真实 DOM
</script>

<template>
  <nav
    ref="navRef"
    class="app-nav relative flex flex-col gap-1 max-[768px]:flex-row max-[768px]:flex-wrap max-[768px]:gap-2"
    aria-label="应用菜单"
    @pointerover="handlePointerOver"
    @pointerleave="handlePointerLeave"
    @focusin="handleFocusIn"
    @focusout="handleFocusOut"
  >
    <span class="ui-hover-frame" :style="frameStyle" aria-hidden="true" />
    <RouterLink
      class="app-nav__link ui-type-body relative z-[1] block w-full cursor-pointer border-0 bg-transparent p-3 text-left text-muted-strong! no-underline hover:text-ink! focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring aria-[current=page]:text-ink! max-[768px]:w-auto"
      to="/"
    >
      个人计划
    </RouterLink>
    <RouterLink
      class="app-nav__link ui-type-body relative z-[1] block w-full cursor-pointer border-0 bg-transparent p-3 text-left text-muted-strong! no-underline hover:text-ink! focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring aria-[current=page]:text-ink! max-[768px]:w-auto"
      to="/insights"
    >
      数据统计
    </RouterLink>
  </nav>
</template>

<style scoped>
/*仅覆盖组件库 hover-frame 边框颜色变量*/
.app-nav .ui-hover-frame {
  --ui-hover-frame-color: var(--ui-color-line-strong);
}
</style>
