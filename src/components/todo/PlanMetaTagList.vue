<script setup lang="ts">
//计划状态、延期/临近截止预警、附图数量与自定义标签统一展示条
//供数据统计页「待推进计划」与「近期日程时间轴」复用，保证预警标签展示口径一致。

import { UiFlex, UiTag } from 'photstatt-ui'

import {
  PLAN_STATUS_LABELS,
  PLAN_STATUS_TAG_TYPES,
  type PlanStatus,
  type PlanTag,
} from '@/types/TodoConstant'
import PlanTagBadge from './PlanTagBadge.vue'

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
    <UiTag :type="PLAN_STATUS_TAG_TYPES[status]" size="small">
      {{ PLAN_STATUS_LABELS[status] }}
    </UiTag>
    <UiTag v-if="overdue" type="error" size="small">已延期</UiTag>
    <UiTag v-else-if="deadlineSoon" type="warning" size="small">24h 内截止</UiTag>
    <UiTag v-if="imageCount > 0" type="default" size="small">附图 {{ imageCount }}</UiTag>
    <PlanTagBadge v-for="tag in tags" :key="tag.id" :label="tag.label" :color="tag.color" />
  </UiFlex>
</template>
