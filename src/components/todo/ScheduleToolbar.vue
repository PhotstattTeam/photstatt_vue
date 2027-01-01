<script setup lang="ts">
//日历与甘特图共享的顶部周期导航与视图切换工具栏
//右侧插槽由调用方按需注入刻度说明或时段冲突提示标签。

import { UiButton, UiRadioButton, UiRadioGroup, UiText } from 'photstatt-ui'

import type { ScheduleViewMode } from '@/utils/plan-schedule-layout'

defineProps<{
  heading: string
  mode: ScheduleViewMode
  modeLabels: Readonly<Record<ScheduleViewMode, string>>
}>()

const emit = defineEmits<{
  prev: []
  today: []
  next: []
  'update:mode': [value: string | number | boolean]
}>()
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3">
    <div class="flex flex-wrap items-center gap-2">
      <UiButton attr-type="button" size="small" secondary @click="emit('prev')">上一周期</UiButton>
      <UiButton attr-type="button" size="small" secondary @click="emit('today')">今天</UiButton>
      <UiButton attr-type="button" size="small" secondary @click="emit('next')">下一周期</UiButton>
      <UiText level="item" tag="span" class="ml-1 font-semibold text-ink!">
        {{ heading }}
      </UiText>
    </div>

    <div class="flex flex-wrap items-center gap-3">
      <slot name="extra" />
      <UiRadioGroup
        :value="mode"
        size="small"
        aria-label="日程视图周期"
        @update:value="emit('update:mode', $event)"
      >
        <UiRadioButton value="month">{{ modeLabels.month }}</UiRadioButton>
        <UiRadioButton value="week">{{ modeLabels.week }}</UiRadioButton>
        <UiRadioButton value="day">{{ modeLabels.day }}</UiRadioButton>
      </UiRadioGroup>
    </div>
  </div>
</template>
