<script setup lang="ts">
//计划状态、延期/临近截止预警、附图数量与自定义标签统一展示条
//供数据统计页「待推进计划」与「近期日程时间轴」复用，保证预警标签展示口径一致。

import { UiFlex, UiTag } from 'photstatt-ui'

import { PLAN_STATUS_LABELS, type PlanStatus, type PlanTag } from '@/types/TodoConstant'
import PlanTagBadge from './PlanTagBadge.vue'

//映射普通状态圆点颜色（避免常规状态占用高对比度标签）
const PLAN_STATUS_DOT_CLASSES: Record<PlanStatus, string> = {
  not_started: 'bg-muted/60',
  in_progress: 'bg-accent',
  completed: 'bg-success',
  cancelled: 'bg-muted/40',
}

withDefaults(
  defineProps<{
    status: PlanStatus
    overdue?: boolean
    deadlineSoon?: boolean
    imageCount?: number
    tags?: readonly PlanTag[]
  }>(),
  {
    overdue: false,
    deadlineSoon: false,
    imageCount: 0,
    tags: () => [],
  },
)
</script>

<template>
  <UiFlex :size="8" align="center" wrap>
    <span class="ui-type-meta inline-flex items-center gap-1.5 text-muted-strong!">
      <span class="size-1.5 rounded-full" :class="PLAN_STATUS_DOT_CLASSES[status]" aria-hidden="true" />
      <span>{{ PLAN_STATUS_LABELS[status] }}</span>
    </span>
    <UiTag v-if="overdue" type="error" size="small">已延期</UiTag>
    <UiTag v-else-if="deadlineSoon" type="warning" size="small">24h 内截止</UiTag>
    <span v-if="imageCount > 0" class="ui-type-meta text-muted! tabular-nums">
      附图 {{ imageCount }}
    </span>
    <PlanTagBadge v-for="tag in tags" :key="tag.id" :label="tag.label" :color="tag.color" />
  </UiFlex>
</template>
