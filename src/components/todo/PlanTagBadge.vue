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

//计算安全色值与激活态高对比文字色（复用组件库明暗文字 token）
const safeColor = computed(() => normalizeHexColor(props.color))
const activeTextColor = computed(() =>
  getHexColorLuminance(safeColor.value) > 0.45
    ? 'var(--ui-color-ink)'
    : 'var(--ui-color-text-on-dark)',
)
//按 sRGB 相对亮度自动切换激活态深浅字色，兼顾亮色与深色自定义标签

//注入原生 ak-tag 信号色变量
const tagStyle = computed<Record<string, string>>(() => ({
  '--ak-tag-signal': safeColor.value,
  '--plan-tag-active-text': activeTextColor.value,
}))

//计算是否为纯点击按钮模式（可点击但不可关闭）或组合模式（可点击且可关闭）
const isStandaloneButton = computed(() => props.clickable && !props.closable)
const isSplitInteractive = computed(() => props.clickable && props.closable)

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
  <button
    v-if="isStandaloneButton"
    type="button"
    class="ak-tag ui-tag plan-tag max-w-full rounded-ui! normal-case! transition-[background-color,border-color,color,transform] duration-120"
    :class="[
      `ui-tag--${size}`,
      {
        'plan-tag--dark': surface === 'dark',
        'plan-tag--clickable cursor-pointer select-none hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring':
          !disabled,
        'plan-tag--active': active,
        'cursor-not-allowed opacity-55': disabled,
      },
    ]"
    :style="tagStyle"
    :disabled="disabled"
    :aria-pressed="active"
    :title="title ?? label"
    @click="handleClick"
  >
    <span class="truncate">{{ label }}</span>
  </button>

  <span
    v-else
    class="ak-tag ui-tag plan-tag max-w-full rounded-ui! normal-case! transition-[background-color,border-color,color,transform] duration-120"
    :class="[
      `ui-tag--${size}`,
      {
        'plan-tag--dark': surface === 'dark',
        'plan-tag--clickable cursor-pointer select-none hover:-translate-y-px':
          isSplitInteractive && !disabled,
        'plan-tag--active': active,
        'cursor-not-allowed opacity-55': disabled,
      },
    ]"
    :style="tagStyle"
    :title="title ?? label"
    @click="isSplitInteractive ? handleClick($event) : undefined"
  >
    <button
      v-if="isSplitInteractive"
      type="button"
      class="plan-tag__trigger min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed"
      :disabled="disabled"
      :aria-pressed="active"
      :title="title ?? label"
      @click.stop="handleClick"
    >
      {{ label }}
    </button>
    <span v-else class="truncate">{{ label }}</span>
    <button
      v-if="closable"
      type="button"
      class="ui-tag__close disabled:cursor-not-allowed"
      :disabled="disabled"
      :aria-label="`移除标签：${label}`"
      @click.stop="handleClose"
    >
      ×
    </button>
  </span>
</template>

<style scoped>
.plan-tag__trigger {
  font: inherit;
  line-height: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
}
/*仅保留依赖动态 --ak-tag-signal 变量的 color-mix 态与 ::before 信号条*/
.plan-tag--dark {
  --ak-tag-surface: color-mix(in srgb, var(--ak-tag-signal) 12%, var(--ui-color-ink));
  border-color: color-mix(in srgb, var(--ak-tag-signal) 72%, transparent);
}

.plan-tag--clickable:hover {
  border-color: var(--ak-tag-signal);
  background: color-mix(in srgb, var(--ak-tag-signal) 22%, var(--ui-color-ink));
}

.plan-tag--active {
  --ak-tag-surface: var(--ak-tag-signal);
  --ak-tag-text: var(--plan-tag-active-text);
  border-color: var(--ak-tag-signal);
}

.plan-tag--active::before {
  background: color-mix(in srgb, var(--plan-tag-active-text) 85%, transparent);
}

.plan-tag--active.plan-tag--clickable:hover {
  background: color-mix(in srgb, var(--ak-tag-signal) 88%, var(--ui-color-ink));
}
</style>
