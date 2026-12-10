<script setup lang="ts">
//三态外观主题切换控件（浅色/深色/系统）
//二期新增主题时只需扩展 THEME_MODES 常量

import { UiRadioButton, UiRadioGroup } from 'photstatt-ui'

import { useThemeStore } from '@/stores/theme'
import { isThemeMode, THEME_MODE_LABELS, THEME_MODES } from '@/utils/theme'

//声明是否铺满父容器宽度配置
withDefaults(
  defineProps<{
    block?: boolean
  }>(),
  {
    block: false,
  },
)

//读取全局主题 Store
const themeStore = useThemeStore()

//校验分段组件回调值并更新主题模式
function handleThemeChange(value: string | number | boolean): void {
  if (isThemeMode(value)) {
    themeStore.setTheme(value)
  }
}
//UiRadioGroup 的 update:value 为宽类型，通过类型守卫安全收窄
</script>

<template>
  <UiRadioGroup
    class="theme-switcher"
    :class="{ 'theme-switcher--block': block }"
    :value="themeStore.mode"
    size="tiny"
    aria-label="切换页面主题"
    @update:value="handleThemeChange"
  >
    <UiRadioButton v-for="item in THEME_MODES" :key="item" :value="item">
      {{ THEME_MODE_LABELS[item] }}
    </UiRadioButton>
  </UiRadioGroup>
</template>

<style scoped>
.theme-switcher.ak-segmented {
  background: var(--ui-surface-subtle);
  border: var(--ui-border-width) solid var(--ui-color-line);
}

.theme-switcher.ui-radio-group :deep(.ak-segmented__item) {
  transition:
    background-color var(--ui-motion-fast) var(--ui-ease-standard),
    color var(--ui-motion-fast) var(--ui-ease-standard);
}

.theme-switcher.ui-radio-group :deep(.ak-segmented__item:not([aria-checked='true'])) {
  color: var(--ui-color-muted);
}

.theme-switcher.ui-radio-group :deep(.ak-segmented__item:not([aria-checked='true']):not(:disabled):hover) {
  color: var(--ui-color-text-on-light);
  background: var(--ui-surface-hover);
}

.theme-switcher.ui-radio-group :deep(.ak-segmented__item[aria-checked='true']) {
  color: var(--ui-action-primary-text);
  background: var(--ui-action-primary-bg);
}

.theme-switcher--block {
  display: flex;
  width: 100%;
}

.theme-switcher--block :deep(.ak-segmented__item) {
  flex: 1;
  min-width: 0;
}
</style>
