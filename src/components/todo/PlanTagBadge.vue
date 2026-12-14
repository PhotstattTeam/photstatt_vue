<script setup lang="ts">
//支持自定义颜色的计划标签展示组件
//二期直接复用本组件。

import { computed } from 'vue'

import { getHexColorLuminance, normalizeHexColor } from '@/utils/plan'

//声明标签文本、颜色与交互属性
const props = withDefaults(
  defineProps<{
    label: string
    color: string
    size?: 'small' | 'medium'
    surface?: 'auto' | 'dark'
    closable?: boolean
    clickable?: boolean
    active?: boolean
    disabled?: boolean
    title?: string
  }>(),
  {
    size: 'small',
    surface: 'auto',
    closable: false,
    clickable: false,
    active: false,
    disabled: false,
    title: undefined,
  },
)

//声明点击与关闭事件
const emit = defineEmits<{
  click: [event: MouseEvent]
  close: [event: MouseEvent]
}>()

//计算安全色值与激活态高对比文字色
const safeColor = computed(() => normalizeHexColor(props.color))
const activeTextColor = computed(() =>
  getHexColorLuminance(safeColor.value) > 0.45 ? '#111315' : '#F3F4EF',
)
//按 sRGB 相对亮度自动切换激活态深浅字色，兼顾亮色与深色自定义标签

//注入原生 ak-tag 信号色变量
const tagStyle = computed<Record<string, string>>(() => ({
  '--ak-tag-signal': safeColor.value,
  '--plan-tag-active-text': activeTextColor.value,
}))

//处理标签主体点击交互
function handleClick(event: MouseEvent): void {
  if (props.disabled || !props.clickable) return
  emit('click', event)
}

//处理标签移除按钮点击
function handleClose(event: MouseEvent): void {
  event.stopPropagation()
  if (props.disabled) return
  emit('close', event)
}
//阻止冒泡避免删除标签时误触发主体点击事件
</script>

<template>
  <span
    class="ak-tag ui-tag plan-tag"
    :class="[
      `ui-tag--${size}`,
      {
        'plan-tag--dark': surface === 'dark',
        'plan-tag--clickable': clickable && !disabled,
        'plan-tag--active': active,
        'plan-tag--disabled': disabled,
      },
    ]"
    :style="tagStyle"
    :role="clickable ? 'button' : undefined"
    :tabindex="clickable && !disabled ? 0 : undefined"
    :aria-pressed="clickable ? active : undefined"
    :title="title ?? label"
    @click="handleClick"
    @keydown.enter.prevent="clickable && !disabled && emit('click', $event as unknown as MouseEvent)"
    @keydown.space.prevent="clickable && !disabled && emit('click', $event as unknown as MouseEvent)"
  >
    <span class="plan-tag__label">{{ label }}</span>
    <button
      v-if="closable"
      type="button"
      class="ui-tag__close"
      :disabled="disabled"
      :aria-label="`移除标签：${label}`"
      @click="handleClose"
    >
      ×
    </button>
  </span>
</template>

<style scoped>
.plan-tag {
  max-width: 100%;
  border-radius: var(--ui-radius, 0);
  text-transform: none;
  transition:
    background-color var(--ui-motion-fast) var(--ui-ease-standard),
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    color var(--ui-motion-fast) var(--ui-ease-standard),
    transform var(--ui-motion-fast) var(--ui-ease-standard);
}

.plan-tag__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan-tag--dark {
  --ak-tag-surface: color-mix(in srgb, var(--ak-tag-signal) 12%, #0d1014);
  border-color: color-mix(in srgb, var(--ak-tag-signal) 72%, transparent);
}

.plan-tag--clickable {
  cursor: pointer;
  user-select: none;
}

.plan-tag--clickable:hover {
  border-color: var(--ak-tag-signal);
  background: color-mix(in srgb, var(--ak-tag-signal) 22%, #111315);
  transform: translateY(-1px);
}

.plan-tag--clickable:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.plan-tag--active {
  --ak-tag-surface: var(--ak-tag-signal);
  --ak-tag-text: var(--plan-tag-active-text);
  border-color: var(--ak-tag-signal);
}

.plan-tag--active::before {
  background: color-mix(in srgb, var(--plan-tag-active-text) 85%, transparent);
}

.plan-tag--active:hover {
  background: color-mix(in srgb, var(--ak-tag-signal) 88%, #000);
}

.plan-tag--disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.plan-tag .ui-tag__close:disabled {
  cursor: not-allowed;
}
</style>
