<script setup lang="ts">
//侧边栏与顶栏账号菜单及角色标识组件
//二期新增个人设置入口时扩展菜单项列表。

import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  UiDropdown,
  UiTag,
  UiText,
  useMessage,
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

//初始化路由、认证状态与消息提示
const router = useRouter()
const authStore = useAuthStore()
const message = useMessage()
const menuOpen = ref(false)

//按展示形态计算下拉菜单弹出方向
const dropdownPlacement = computed<FloatingPlacement>(() =>
  props.compact ? 'bottom-end' : 'right-end',
)
//侧边栏模式向右弹出，顶栏紧凑模式向下右对齐避免溢出视口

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

//响应菜单项点击并执行退出登录
async function handleSelect(key: DropdownKey): Promise<void> {
  if (key !== 'logout') return

  authStore.logout()
  message.info('已退出登录')
  await router.replace('/login')
}
//本组件位于 UiMessageProvider 内层，用 replace 防止退出后按后退回跳
</script>

<template>
  <div class="account-menu" :class="{ 'account-menu--compact': compact }">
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
          class="account-trigger"
          :class="{
            'account-trigger--open': menuOpen,
            'account-trigger--compact': compact,
          }"
          :aria-label="triggerAriaLabel"
        >
          <span class="account-trigger__info">
            <span v-if="!compact" class="account-trigger__top">
              <UiText level="meta" tag="span" class="account-trigger__label"> 当前账号 </UiText>
              <UiTag
                v-if="authStore.isAdmin"
                size="small"
                type="warning"
                class="account-trigger__role"
              >
                {{ SYSTEM_ROLE_LABELS.admin }}
              </UiTag>
            </span>

            <span class="account-trigger__name-row">
              <UiText level="support" tag="span" class="account-trigger__name">
                {{ currentUserName }}
              </UiText>
              <UiTag
                v-if="compact && authStore.isAdmin"
                size="small"
                type="warning"
                class="account-trigger__role"
              >
                {{ SYSTEM_ROLE_LABELS.admin }}
              </UiTag>
            </span>

            <UiText
              v-if="!compact && authStore.currentEmail"
              level="meta"
              tag="span"
              class="account-trigger__email"
            >
              {{ authStore.currentEmail }}
            </UiText>
          </span>

          <span
            class="account-trigger__chevron"
            :class="{ 'account-trigger__chevron--down': compact }"
            aria-hidden="true"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75">
              <path
                v-if="compact"
                d="M3.5 6L8 10.5L12.5 6"
                stroke-linecap="square"
                stroke-linejoin="miter"
              />
              <path v-else d="M6 3.5L10.5 8L6 12.5" stroke-linecap="square" stroke-linejoin="miter" />
            </svg>
          </span>
        </button>
      </template>
    </UiDropdown>
  </div>
</template>

<style scoped>
.account-menu {
  width: 100%;
}

.account-menu--compact {
  width: auto;
}

.account-menu :deep(.ui-dropdown-trigger) {
  display: block;
  width: 100%;
}

.account-menu--compact :deep(.ui-dropdown-trigger) {
  display: inline-flex;
  width: auto;
}

.account-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-2);
  width: 100%;
  padding: var(--ui-space-3);
  color: var(--ui-color-text-on-light);
  text-align: left;
  background: transparent;
  border: var(--ui-border-width) solid transparent;
  cursor: pointer;
  transition:
    background-color var(--ui-motion-base) var(--ui-ease-standard),
    border-color var(--ui-motion-base) var(--ui-ease-standard),
    box-shadow var(--ui-motion-base) var(--ui-ease-standard);
}

.account-trigger:hover,
.account-trigger:focus-visible,
.account-trigger--open {
  background: var(--ui-surface-hover);
  border-color: var(--ui-color-line);
  box-shadow: 0 4px 14px color-mix(in srgb, #000 10%, transparent);
}

:global([data-ui-theme='dark']) .account-trigger:hover,
:global([data-ui-theme='dark']) .account-trigger:focus-visible,
:global([data-ui-theme='dark']) .account-trigger--open {
  box-shadow: 0 6px 18px color-mix(in srgb, #000 38%, transparent);
}

.account-trigger:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: -2px;
}

.account-trigger__info {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  min-width: 0;
  flex: 1;
}

.account-trigger__top,
.account-trigger__name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
  min-width: 0;
}

.account-trigger__role {
  flex: none;
}

.account-trigger__label,
.account-trigger__email {
  margin: 0;
  color: var(--ui-color-muted);
  word-break: break-all;
}

.account-trigger__name {
  margin: 0;
  color: var(--ui-color-text-on-light);
  word-break: break-word;
}

.account-trigger__chevron {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--ui-color-muted);
  transition:
    transform var(--ui-motion-base) var(--ui-ease-standard),
    color var(--ui-motion-base) var(--ui-ease-standard);
}

.account-trigger__chevron svg {
  width: 100%;
  height: 100%;
}

.account-trigger--compact {
  width: auto;
  padding: var(--ui-space-1) var(--ui-space-3);
  border-color: var(--ui-color-line);
  background: var(--ui-surface-subtle);
}

.account-trigger--compact .account-trigger__info {
  flex: 0 1 auto;
}

.account-trigger--compact .account-trigger__name {
  white-space: nowrap;
}

.account-trigger:hover .account-trigger__chevron,
.account-trigger:focus-visible .account-trigger__chevron,
.account-trigger--open .account-trigger__chevron {
  color: var(--ui-color-text-on-light);
  transform: translateX(2px);
}

.account-trigger:hover .account-trigger__chevron--down,
.account-trigger:focus-visible .account-trigger__chevron--down,
.account-trigger--open .account-trigger__chevron--down {
  transform: translateY(1px);
}
</style>
