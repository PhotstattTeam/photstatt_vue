<script setup lang="ts">
//应用根壳层：主题 Provider、侧边栏与转场
//二期新增业务页面时直接扩展侧边栏导航链接

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, type RouteLocationNormalizedLoaded } from 'vue-router'
import {
  UiConfigProvider,
  UiMessageProvider,
  UiNotificationProvider,
  UiText,
  UiTransitionScreen,
  useHoverFrame,
} from 'photstatt-ui'

import AccountMenu from '@/components/common/AccountMenu.vue'
import SiteLinks from '@/components/common/link.vue'
import ThemeSwitcher from '@/components/common/ThemeSwitcher.vue'
import { useThemeStore } from '@/stores/theme'

//初始化路由与主题状态
const route = useRoute()
const themeStore = useThemeStore()

//按路由元信息控制主侧边栏与认证页主题条
const showSidebar = computed(() => route.meta.layout === 'app')
const showAuthThemeBar = computed(() => route.meta.layout === 'auth')

//解析视图切换键以复用同组页面实例
function resolveRouteViewKey(viewRoute: RouteLocationNormalizedLoaded): string {
  if (typeof viewRoute.meta.transitionGroup === 'string') {
    return viewRoute.meta.transitionGroup
  }
  return viewRoute.matched[0]?.path ?? viewRoute.path
}
//同一文档组内的列表与正文共享实例，避免侧边栏重建与整页模糊闪烁

//配置侧边栏共享悬停框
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

//维护全屏页面过渡层状态与定时器
const transitionVisible = ref(false)
const transitionEyebrow = 'PHOTSTATT'
const transitionTitle = ref('')
const transitionDescription = ref('')
let hideTimer: number | undefined

//读取当前目标路由的转场标题与描述
function resolveTransitionMeta(): { title: string; description: string } {
  const title =
    typeof route.meta.transitionTitle === 'string' ? route.meta.transitionTitle : 'PHOTSTATT'
  const description =
    typeof route.meta.transitionDescription === 'string' ? route.meta.transitionDescription : ''
  return { title, description }
}

//检测系统是否开启减少动态效果偏好
function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
//使用可选链兼容无 matchMedia 的测试运行环境

//监听真实路径切换并按模块分组触发转场
watch(
  () => ({
    path: route.path,
    group: typeof route.meta.transitionGroup === 'string' ? route.meta.transitionGroup : '',
  }),
  (next, previous) => {
    if (!previous) return
    if (next.path === previous.path) return
    if (next.group && next.group === previous.group) return
    if (prefersReducedMotion()) return

    const meta = resolveTransitionMeta()
    transitionTitle.value = meta.title
    transitionDescription.value = meta.description
    transitionVisible.value = true

    window.clearTimeout(hideTimer)
    hideTimer = window.setTimeout(() => {
      transitionVisible.value = false
    }, 700)
  },
)
//同属 docs 模块内部切文章时跳过全屏遮罩，仅跨顶级模块切换时展示转场

//路径或侧边栏显隐变化后重测悬停框位置
watch(
  [() => route.path, showSidebar],
  async ([, visible]) => {
    if (!visible) return
    await nextTick()
    refresh()
  },
  { immediate: true },
)

//卸载前清理残留转场定时器
onBeforeUnmount(() => {
  window.clearTimeout(hideTimer)
})
</script>

<template>
  <UiConfigProvider :theme="themeStore.mode" locale="zh-CN">
    <UiMessageProvider>
      <UiNotificationProvider>
        <div class="app-layout" :class="{ 'app-shell': showSidebar }">
          <aside v-if="showSidebar" class="app-sidebar" aria-label="主导航">
            <div class="app-brand">
              <UiText level="meta" tag="p" class="app-brand__eyebrow">PHOTSTATT</UiText>
              <UiText level="support" tag="p" class="app-brand__sub">PHASE 1 · 个人计划</UiText>
            </div>

            <nav
              ref="navRef"
              class="app-nav"
              aria-label="应用菜单"
              @pointerover="handlePointerOver"
              @pointerleave="handlePointerLeave"
              @focusin="handleFocusIn"
              @focusout="handleFocusOut"
            >
              <span class="ui-hover-frame" :style="frameStyle" aria-hidden="true" />
              <RouterLink class="app-nav__link ui-type-body" to="/"> 个人计划 </RouterLink>
              <RouterLink class="app-nav__link ui-type-body" to="/insights"> 数据统计 </RouterLink>
            </nav>

            <div class="app-sidebar__bottom">
              <section class="app-sidebar__theme" aria-label="外观主题设置">
                <UiText level="meta" tag="p" class="app-sidebar__label">外观主题</UiText>
                <ThemeSwitcher block />
              </section>

              <footer class="app-sidebar__footer">
                <AccountMenu />
              </footer>
            </div>
          </aside>

          <div v-else-if="showAuthThemeBar" class="auth-theme-bar">
            <ThemeSwitcher />
          </div>

          <div class="app-main">
            <div class="app-main__content">
              <RouterView v-slot="{ Component, route: viewRoute }">
                <Transition name="app-page" mode="out-in">
                  <component :is="Component" :key="resolveRouteViewKey(viewRoute)" />
                </Transition>
              </RouterView>
            </div>

            <footer class="app-footer" aria-label="页面底部链接">
              <SiteLinks />
            </footer>
          </div>
        </div>

        <UiTransitionScreen
          :show="transitionVisible"
          :eyebrow="transitionEyebrow"
          :title="transitionTitle"
          :description="transitionDescription"
        />
      </UiNotificationProvider>
    </UiMessageProvider>
  </UiConfigProvider>
</template>

<style scoped>
.app-layout {
  position: relative;
  min-height: 100vh;
  background: var(--ui-surface-canvas);
}

.app-shell {
  display: grid;
  grid-template-columns: 15rem minmax(0, 1fr);
}

.auth-theme-bar {
  position: fixed;
  top: var(--ui-space-4);
  right: var(--ui-space-4);
  z-index: var(--ui-z-header);
}

.app-sidebar {
  position: sticky;
  top: 0;
  z-index: 3100;
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-6);
  height: 100vh;
  padding: var(--ui-space-6) var(--ui-space-4);
  background: var(--ui-color-paper);
  color: var(--ui-color-text-on-light);
  border-right: var(--ui-border-width) solid var(--ui-color-line);
  overflow-y: auto;
}

.app-brand {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  padding: 0 var(--ui-space-3);
}

.app-brand__eyebrow {
  margin: 0;
  color: var(--ui-color-accent);
}

.app-brand__sub {
  margin: 0;
  color: var(--ui-color-muted);
}

.app-nav {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
}

.app-nav__link {
  position: relative;
  z-index: 1;
  display: block;
  width: 100%;
  padding: var(--ui-space-3) var(--ui-space-3);
  color: var(--ui-color-muted-strong);
  text-align: left;
  text-decoration: none;
  background: transparent;
  border: none;
  cursor: pointer;
}

.app-nav__link:hover,
.app-nav__link[aria-current='page'] {
  color: var(--ui-color-text-on-light);
}

.app-nav__link:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: -2px;
}

.app-nav .ui-hover-frame {
  --ui-hover-frame-color: var(--ui-color-line-strong);
}

.app-sidebar__bottom {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-4);
  margin-top: auto;
}

.app-sidebar__theme {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  padding: 0 var(--ui-space-3);
}

.app-sidebar__footer {
  padding-top: var(--ui-space-3);
  border-top: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.app-sidebar__label {
  margin: 0;
  color: var(--ui-color-muted);
}

.app-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 100vh;
}

.app-main__content {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  min-width: 0;
}

.app-footer {
  flex: none;
  padding: var(--ui-space-5) var(--ui-space-4);
  border-top: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.app-page-enter-active,
.app-page-leave-active {
  transition:
    opacity 450ms var(--ui-ease-standard),
    filter 450ms var(--ui-ease-standard);
  will-change: opacity, filter;
}

.app-page-enter-from {
  opacity: 0;
  filter: blur(12px);
}

.app-page-leave-active {
  transition-duration: 300ms;
}

.app-page-leave-to {
  opacity: 0;
  filter: blur(16px);
}

@media (max-width: 768px) {
  .app-shell {
    grid-template-columns: 1fr;
  }

  .app-sidebar {
    position: sticky;
    height: auto;
    gap: var(--ui-space-3);
    padding: var(--ui-space-4);
    border-right: none;
    border-bottom: var(--ui-border-width) solid var(--ui-color-line);
  }

  .app-nav {
    flex-direction: row;
    flex-wrap: wrap;
    gap: var(--ui-space-2);
  }

  .app-nav__link {
    width: auto;
  }

  .app-sidebar__bottom {
    margin-top: 0;
    gap: var(--ui-space-3);
  }

  .app-sidebar__theme {
    padding: 0;
  }

  .app-sidebar__footer {
    padding: var(--ui-space-3) 0 0;
  }

  .app-shell .app-main {
    min-height: 0;
  }
}

@media (max-width: 640px) {
  .auth-theme-bar {
    position: static;
    display: flex;
    justify-content: flex-end;
    padding: var(--ui-space-4) var(--ui-space-4) 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .app-page-enter-active,
  .app-page-leave-active {
    transition-duration: 1ms;
  }
}
</style>
