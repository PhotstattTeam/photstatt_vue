<script setup lang="ts">
//应用根壳层：主题 Provider、侧边栏与转场
//二期新增业务页面时直接扩展侧边栏导航链接

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  RouterLink,
  RouterView,
  useRoute,
  useRouter,
  type RouteLocationNormalizedLoaded,
} from 'vue-router'
import {
  UiConfigProvider,
  UiDialogProvider,
  UiMessageProvider,
  UiNotificationProvider,
  UiText,
  UiTransitionScreen,
  useHoverFrame,
} from 'photstatt-ui'

import brandLogoUrl from '@/assets/photstatt-logo.png'
import AccountMenu from '@/components/common/AccountMenu.vue'
import SiteLinks from '@/components/common/link.vue'
import ThemeSwitcher from '@/components/common/ThemeSwitcher.vue'
import { PLAN_GROUPS_STORAGE_KEY_PREFIX } from '@/repositories/local-plan-group-repository'
import { PLANS_STORAGE_KEY_PREFIX } from '@/repositories/local-plan-repository'
import { HOME_ROUTE_NAME, resolveAccessRedirect } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useTodoStore } from '@/stores/todo'
import { SESSION_STORAGE_KEY } from '@/utils/session'
import { buildScopedStorageKey } from '@/utils/storage'
import { THEME_STORAGE_KEY } from '@/utils/theme'

//初始化路由、认证、计划与主题状态
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const todoStore = useTodoStore()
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

//点击品牌标识时：已在纯净主页且存在滚动偏移则回到顶部，其他情况交由 RouterLink 正常重定向至主页
function handleBrandClick(event: MouseEvent): void {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
    return
  }
  const isAtCleanHome =
    route.name === HOME_ROUTE_NAME && !route.hash && Object.keys(route.query).length === 0
  if (isAtCleanHome && window.scrollY > 0 && typeof window.scrollTo === 'function') {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
  }
}

//监听真实路径切换并按模块分组触发转场（原始值数组源避免每次求值分配对象）
watch(
  [
    () => route.path,
    () => (typeof route.meta.transitionGroup === 'string' ? route.meta.transitionGroup : ''),
  ],
  ([nextPath, nextGroup], previous) => {
    if (!previous) return
    const [prevPath, prevGroup] = previous
    if (nextPath === prevPath) return
    if ((nextGroup && nextGroup === prevGroup) || prefersReducedMotion()) {
      window.clearTimeout(hideTimer)
      transitionVisible.value = false
      return
    }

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

//根据最新会话状态校正当前路由访问权限
function reconcileRouteAccess(): void {
  const redirectTarget = resolveAccessRedirect(route, authStore)
  if (redirectTarget) {
    void router.replace(redirectTarget)
  }
}

//响应其他标签页对 localStorage 的修改，同步登录态、计划列表与主题偏好
function handleStorageSync(event: StorageEvent): void {
  if (event.storageArea && event.storageArea !== window.localStorage) return

  if (event.key === null || event.key === THEME_STORAGE_KEY) {
    themeStore.restoreTheme()
  }

  if (event.key === null || event.key === SESSION_STORAGE_KEY) {
    authStore.restoreSession()
    reconcileRouteAccess()
    return
  }

  const email = authStore.currentEmail.trim()
  const currentPlanKey = email ? buildScopedStorageKey(PLANS_STORAGE_KEY_PREFIX, email) : ''
  const currentGroupKey = email
    ? buildScopedStorageKey(PLAN_GROUPS_STORAGE_KEY_PREFIX, email)
    : ''
  if (currentPlanKey && event.key === currentPlanKey && authStore.isAuthenticated) {
    void todoStore.load({ silent: true }).catch(() => {})
  }
  if (currentGroupKey && event.key === currentGroupKey && authStore.isAuthenticated) {
    void todoStore.loadGroups({ silent: true }).catch(() => {})
  }
}

onMounted(() => {
  window.addEventListener('storage', handleStorageSync)
})

//卸载前清理残留转场定时器与跨标签页存储监听
onBeforeUnmount(() => {
  window.clearTimeout(hideTimer)
  window.removeEventListener('storage', handleStorageSync)
})
</script>

<template>
  <UiConfigProvider :theme="themeStore.mode" locale="zh-CN">
    <UiDialogProvider>
      <UiMessageProvider>
        <UiNotificationProvider>
        <div
          class="relative min-h-screen bg-canvas"
          :class="{
            'app-shell grid grid-cols-[15rem_minmax(0,1fr)] max-[768px]:grid-cols-1': showSidebar,
          }"
        >
          <aside
            v-if="showSidebar"
            class="app-sidebar sticky top-0 z-[var(--ui-z-header)] flex h-screen flex-col gap-6 overflow-y-auto border-r border-line bg-paper px-4 py-6 text-ink max-[768px]:h-auto max-[768px]:gap-3 max-[768px]:border-r-0 max-[768px]:border-b max-[768px]:p-4"
            aria-label="主导航"
          >
            <div class="px-3">
              <RouterLink
                class="app-brand inline-flex max-w-full items-center gap-2.5 no-underline outline-none focus:outline-none focus-visible:outline-none"
                :to="{ name: HOME_ROUTE_NAME }"
                aria-label="PHOTSTATT，返回主页"
                @click="handleBrandClick"
              >
                <img
                  class="app-brand__logo size-7 shrink-0 select-none object-contain"
                  :src="brandLogoUrl"
                  alt=""
                  aria-hidden="true"
                  width="28"
                  height="28"
                  decoding="async"
                />
                <UiText
                  level="meta"
                  tag="span"
                  strong
                  class="app-brand__title m-0 block whitespace-nowrap text-accent!"
                >
                  PHOTSTATT
                </UiText>
              </RouterLink>
            </div>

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

            <div class="mt-auto flex flex-col gap-4 max-[768px]:mt-0 max-[768px]:gap-3">
              <section
                class="flex flex-col gap-2 px-3 max-[768px]:p-0"
                aria-label="外观主题设置"
              >
                <UiText level="meta" tag="p" class="m-0 text-muted!">外观主题</UiText>
                <ThemeSwitcher block />
              </section>

              <footer class="border-t border-line-soft pt-3 max-[768px]:px-0 max-[768px]:pb-0">
                <AccountMenu />
              </footer>
            </div>
          </aside>

          <div
            v-else-if="showAuthThemeBar"
            class="auth-theme-bar fixed top-4 right-4 z-[var(--ui-z-header)] max-[640px]:static max-[640px]:flex max-[640px]:justify-end max-[640px]:px-4 max-[640px]:pt-4"
          >
            <ThemeSwitcher />
          </div>

          <div
            class="flex min-h-screen min-w-0 flex-col"
            :class="{ 'max-[768px]:min-h-0': showSidebar }"
          >
            <div class="flex min-w-0 flex-[1_0_auto] flex-col">
              <RouterView v-slot="{ Component, route: viewRoute }">
                <Transition name="app-page" mode="out-in">
                  <component :is="Component" :key="resolveRouteViewKey(viewRoute)" />
                </Transition>
              </RouterView>
            </div>

            <footer
              class="app-footer flex-none border-t border-line-soft px-4 py-5"
              aria-label="页面底部链接"
            >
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
    </UiDialogProvider>
  </UiConfigProvider>
</template>

<style scoped>
/*侧边栏品牌标识放大字号，复用组件库排版与字距 token*/
.app-brand__title {
  font-size: var(--ui-font-size-xl);
  line-height: 1.15;
  letter-spacing: var(--ui-letter-spacing-wide);
}

/*仅保留 hover-frame 颜色变量与路由切页模糊过渡*/
.app-nav .ui-hover-frame {
  --ui-hover-frame-color: var(--ui-color-line-strong);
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

@media (prefers-reduced-motion: reduce) {
  .app-page-enter-active,
  .app-page-leave-active {
    transition-duration: 1ms;
  }
}
</style>
