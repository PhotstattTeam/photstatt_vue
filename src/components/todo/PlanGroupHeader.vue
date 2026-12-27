<script setup lang="ts">
//计划列表视图与甘特图共享的分组折叠头与虚拟项目计划组排序操作
//统一折叠展开无障碍属性与首尾虚拟组按钮禁用态，避免两处视图交互分叉。

import { UiButton, UiIcon, UiTag, UiText } from 'photstatt-ui'

import type { WorkspaceGroupBucket } from '@/utils/plan-filter'

withDefaults(
  defineProps<{
    bucket: WorkspaceGroupBucket
    count: number
    collapsed: boolean
    isVirtualFirst?: boolean
    isVirtualLast?: boolean
    compact?: boolean
  }>(),
  {
    isVirtualFirst: false,
    isVirtualLast: false,
    compact: false,
  },
)

const emit = defineEmits<{
  'toggle-collapse': [groupId: string]
  'move-virtual': [payload: { groupId: string; direction: 'up' | 'down' }]
}>()
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center justify-between gap-2">
    <button
      type="button"
      class="flex min-w-0 flex-1 cursor-pointer items-center border-0 bg-transparent p-0 text-left text-ink"
      :class="compact ? 'gap-1.5' : 'gap-2'"
      :aria-expanded="!collapsed"
      @click="emit('toggle-collapse', bucket.id)"
    >
      <span class="ui-type-meta text-muted">{{ collapsed ? '▸' : '▾' }}</span>
      <span v-if="compact" class="ui-type-support truncate font-semibold text-ink">
        {{ bucket.label }}
      </span>
      <UiText v-else level="item" tag="span" class="truncate text-ink!">
        {{ bucket.label }}
      </UiText>
      <span v-if="compact" class="ui-type-meta flex-none text-muted">({{ count }})</span>
      <template v-else>
        <UiTag size="small" type="default">{{ count }} 条</UiTag>
        <UiTag v-if="bucket.readOnly" size="small" type="info">项目计划组 · 只读</UiTag>
      </template>
    </button>

    <div v-if="bucket.kind === 'project'" class="flex flex-none items-center gap-0.5">
      <UiButton
        attr-type="button"
        size="small"
        tertiary
        :disabled="isVirtualFirst"
        :aria-label="`上移项目计划组：${bucket.label}`"
        @click="emit('move-virtual', { groupId: bucket.id, direction: 'up' })"
      >
        <template #icon>
          <UiIcon name="arrow-up" :size="compact ? 12 : 14" />
        </template>
      </UiButton>
      <UiButton
        attr-type="button"
        size="small"
        tertiary
        :disabled="isVirtualLast"
        :aria-label="`下移项目计划组：${bucket.label}`"
        @click="emit('move-virtual', { groupId: bucket.id, direction: 'down' })"
      >
        <template #icon>
          <UiIcon name="arrow-down" :size="compact ? 12 : 14" />
        </template>
      </UiButton>
    </div>
  </div>
</template>
