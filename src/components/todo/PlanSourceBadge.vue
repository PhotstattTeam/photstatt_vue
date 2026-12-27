<script setup lang="ts">
//计划来源徽标：以颜色、图标与文字同时区分“个人自建”与“项目分配”
//遵循 PRD 无障碍要求，避免仅靠颜色传达计划来源；供列表、日历与甘特图复用。

import { computed } from 'vue'

import { PLAN_SOURCE_LABELS, type PlanSource } from '@/types/TodoConstant'

//定义来源徽标入参（compact 用于日历/甘特图紧凑槽位）
const props = withDefaults(
  defineProps<{
    source: PlanSource
    projectName?: string
    subProjectName?: string
    compact?: boolean
  }>(),
  {
    projectName: undefined,
    subProjectName: undefined,
    compact: false,
  },
)

//派生展示文案与完整悬浮提示
const displayText = computed(() => {
  if (props.source === 'project') {
    if (props.compact) {
      return props.projectName?.trim() || PLAN_SOURCE_LABELS.project
    }
    const parts = [props.projectName?.trim(), props.subProjectName?.trim()].filter(Boolean)
    return parts.length > 0 ? `项目 · ${parts.join(' / ')}` : PLAN_SOURCE_LABELS.project
  }
  return props.compact ? '自建' : PLAN_SOURCE_LABELS.personal
})

const titleText = computed(() => {
  if (props.source === 'project') {
    const parts = [props.projectName?.trim(), props.subProjectName?.trim()].filter(Boolean)
    return parts.length > 0 ? `来源：项目分配（${parts.join(' / ')}）` : '来源：项目分配'
  }
  return '来源：个人自建'
})
</script>

<template>
  <span
    class="plan-source-badge ui-type-meta inline-flex max-w-full items-center gap-1 rounded-tag border px-2 py-0.5 leading-tight"
    :class="
      source === 'project'
        ? 'plan-source-badge--project border-accent/60 bg-accent/12 text-accent!'
        : 'plan-source-badge--personal border-line bg-subtle text-muted-strong!'
    "
    :title="titleText"
  >
    <svg
      v-if="source === 'project'"
      class="size-3 flex-none"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      aria-hidden="true"
    >
      <path d="M2 4.25h4.25L7.6 5.8H14v6.7H2V4.25Z" />
    </svg>
    <svg
      v-else
      class="size-3 flex-none"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      aria-hidden="true"
    >
      <circle cx="8" cy="5.2" r="2.4" />
      <path d="M3.2 13.2c.6-2.2 2.4-3.4 4.8-3.4s4.2 1.2 4.8 3.4" />
    </svg>
    <span class="truncate">{{ displayText }}</span>
  </span>
</template>
