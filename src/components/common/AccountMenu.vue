<script setup lang="ts">
//侧边栏与顶栏账号菜单及角色标识组件
//二期新增个人设置入口时扩展菜单项列表。

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  UiDropdown,
  UiTag,
  UiText,
  type DropdownKey,
  type DropdownOption,
  type FloatingPlacement,
} from 'photstatt-ui'

import { useAuthStore } from '@/stores/auth'
import { SYSTEM_ROLE_LABELS } from '@/types/Account'

//声明紧凑顶栏形态配置
const props = withDefaults(
  defineProps<{
    compact?: boolean
  }>(),
  {
    compact: false,
  },
)

//定义账号菜单项配置
const ACCOUNT_MENU_OPTIONS: DropdownOption[] = [
  {
    key: 'logout',
    label: '退出登录',
  },
]

//初始化路由与认证状态
const router = useRouter()
const authStore = useAuthStore()
const menuOpen = ref(false)
const isCompactViewport = ref(false)
let compactMediaQuery: MediaQueryList | null = null

function handleCompactMediaChange(event: MediaQueryListEvent): void {
  isCompactViewport.value = event.matches
}

onMounted(() => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  compactMediaQuery = window.matchMedia('(max-width: 768px)')
  isCompactViewport.value = compactMediaQuery.matches
  compactMediaQuery.addEventListener?.('change', handleCompactMediaChange)
})

onBeforeUnmount(() => {
  compactMediaQuery?.removeEventListener?.('change', handleCompactMediaChange)
  compactMediaQuery = null
})

//按展示形态与视口宽度计算下拉菜单弹出方向（窄屏向下弹出避免遮挡按钮）
const dropdownPlacement = computed<FloatingPlacement>(() =>
  props.compact || isCompactViewport.value ? 'bottom-end' : 'right-end',
)
//桌面侧边栏模式向右弹出，顶栏紧凑模式与移动端向下右对齐避免覆盖触发按钮

//派生账号主展示名与读屏标签
const currentUserName = computed(() => authStore.displayName || authStore.currentEmail || '本地用户')
const triggerAriaLabel = computed(() =>
  authStore.isAdmin
    ? `账号菜单：${currentUserName.value}（${SYSTEM_ROLE_LABELS.admin}）`
    : `账号菜单：${currentUserName.value}`,
)

//同步下拉菜单展开态，保持触发块聚焦阴影
function handleShowChange(nextShow: boolean): void {
  menuOpen.value = nextShow
}

let loggingOut = false

//响应菜单项点击并执行退出登录（防重入，避免慢网加载登录页期间重复触发提示与跳转）
async function handleSelect(key: DropdownKey): Promise<void> {
  if (key !== 'logout' || loggingOut || !authStore.isAuthenticated) return

  loggingOut = true
  try {
    authStore.logout()
    await router.replace('/login')
  } finally {
    loggingOut = false
  }
}
//退出后立即跳回登录页，用 replace 防止按浏览器后退回跳
</script>

<template>
  <div class="account-menu" :class="compact ? 'account-menu--compact w-auto' : 'w-full'">
    <UiDropdown
      :placement="dropdownPlacement"
      trigger="click"
      size="small"
      :options="ACCOUNT_MENU_OPTIONS"
      @update:show="handleShowChange"
      @select="handleSelect"
    >
      <template #trigger>
        <button
          type="button"
          class="account-trigger group flex cursor-pointer items-center justify-between gap-2 border text-left text-ink transition-[background-color,border-color,box-shadow] duration-180 hover:border-line hover:bg-hover hover:shadow-[0_4px_14px_rgb(0_0_0/0.1)] focus-visible:border-line focus-visible:bg-hover focus-visible:shadow-[0_4px_14px_rgb(0_0_0/0.1)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring dark:hover:shadow-[0_6px_18px_rgb(0_0_0/0.38)] dark:focus-visible:shadow-[0_6px_18px_rgb(0_0_0/0.38)]"
          :class="[
            compact
              ? 'w-auto border-line bg-subtle px-3 py-1'
              : 'w-full border-transparent bg-transparent p-3',
            menuOpen
              ? 'border-line! bg-hover! shadow-[0_4px_14px_rgb(0_0_0/0.1)] dark:shadow-[0_6px_18px_rgb(0_0_0/0.38)]'
              : '',
          ]"
          :aria-label="triggerAriaLabel"
        >
          <span
            class="flex min-w-0 flex-col gap-1"
            :class="compact ? 'flex-[0_1_auto]' : 'flex-1'"
          >
            <span v-if="!compact" class="flex min-w-0 flex-wrap items-center gap-2">
              <UiText level="meta" tag="span" class="m-0 break-all text-muted!"> 当前账号 </UiText>
              <UiTag v-if="authStore.isAdmin" size="small" type="warning" class="flex-none">
                {{ SYSTEM_ROLE_LABELS.admin }}
              </UiTag>
            </span>

            <span class="flex min-w-0 flex-wrap items-center gap-2">
              <UiText
                level="support"
                tag="span"
                class="m-0 text-ink!"
                :class="compact ? 'whitespace-nowrap' : 'break-words'"
              >
                {{ currentUserName }}
              </UiText>
              <UiTag
                v-if="compact && authStore.isAdmin"
                size="small"
                type="warning"
                class="flex-none"
              >
                {{ SYSTEM_ROLE_LABELS.admin }}
              </UiTag>
            </span>

            <UiText
              v-if="!compact && authStore.currentEmail"
              level="meta"
              tag="span"
              class="m-0 break-all text-muted!"
            >
              {{ authStore.currentEmail }}
            </UiText>
          </span>

          <span
            class="account-trigger__chevron inline-flex size-4 flex-none items-center justify-center text-muted transition-[transform,color] duration-180 group-hover:text-ink group-focus-visible:text-ink"
            :class="[
              compact
                ? 'group-hover:translate-y-px group-focus-visible:translate-y-px'
                : 'group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5',
              menuOpen ? (compact ? 'translate-y-px text-ink!' : 'translate-x-0.5 text-ink!') : '',
            ]"
            aria-hidden="true"
          >
            <svg
              class="size-full"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
            >
              <path
                v-if="compact"
                d="M3.5 6L8 10.5L12.5 6"
                stroke-linecap="square"
                stroke-linejoin="miter"
              />
              <path
                v-else
                d="M6 3.5L10.5 8L6 12.5"
                stroke-linecap="square"
                stroke-linejoin="miter"
              />
            </svg>
          </span>
        </button>
      </template>
    </UiDropdown>
  </div>
</template>

<style scoped>
.account-menu :deep(.ui-dropdown-trigger) {
  display: block;
  width: 100%;
}

.account-menu--compact :deep(.ui-dropdown-trigger) {
  display: inline-flex;
  width: auto;
}
</style>
