<script setup lang="ts">
//计划行内展开子任务列表组件：默认预览前 5 项，支持勾选完成与三态循环切换
//结构编辑（新增、删除、排序、改标题与截止时间）统一留在编辑抽屉内完成。

import { computed, ref } from 'vue'
import { UiCheckbox, UiText } from 'photstatt-ui'

import {
  PLAN_TASK_STATUS_LABELS,
  type PlanTask,
  type PlanTaskStatus,
} from '@/types/TodoConstant'
import { formatPlanDateTime } from '@/utils/time'

//定义默认折叠预览条数与三态循环顺序
const PREVIEW_LIMIT = 5

const NEXT_TASK_STATUS: Record<PlanTaskStatus, PlanTaskStatus> = {
  todo: 'in_progress',
  in_progress: 'completed',
  completed: 'todo',
}

const TASK_STATUS_DOT_CLASSES: Record<PlanTaskStatus, string> = {
  todo: 'bg-muted/60',
  in_progress: 'bg-accent',
  completed: 'bg-success',
}

//声明组件入参与事件
const props = withDefaults(
  defineProps<{
    tasks: readonly PlanTask[]
    readonly?: boolean
    busyTaskIds?: ReadonlySet<string>
  }>(),
  {
    readonly: false,
    busyTaskIds: () => new Set<string>(),
  },
)

const emit = defineEmits<{
  'change-status': [taskId: string, nextStatus: PlanTaskStatus]
  'open-drawer': []
}>()

//控制超出预览条数时的完整展开状态
const showAll = ref(false)

const orderedTasks = computed(() => [...props.tasks].sort((a, b) => a.order - b.order))
const hasOverflow = computed(() => orderedTasks.value.length > PREVIEW_LIMIT)
const hiddenCount = computed(() => Math.max(0, orderedTasks.value.length - PREVIEW_LIMIT))
const visibleTasks = computed(() =>
  showAll.value || !hasOverflow.value
    ? orderedTasks.value
    : orderedTasks.value.slice(0, PREVIEW_LIMIT),
)
//按任务原始 order 渲染，避免在列表原地切换完成态时条目上下跳动

//判断指定子任务是否正在提交状态更新
function isTaskBusy(taskId: string): boolean {
  return props.busyTaskIds.has(taskId)
}

//处理复选框一键完成或恢复待办
function handleCheckboxToggle(task: PlanTask, checked: boolean): void {
  if (props.readonly || isTaskBusy(task.id)) return
  emit('change-status', task.id, checked ? 'completed' : 'todo')
}

//处理右侧状态按钮三态循环切换
function handleCycleStatus(task: PlanTask): void {
  if (props.readonly || isTaskBusy(task.id)) return
  emit('change-status', task.id, NEXT_TASK_STATUS[task.status])
}
</script>

<template>
  <div
    class="inline-task-list mt-2 flex flex-col gap-1 rounded-ui border border-line-soft bg-subtle/60 px-3 py-2"
    aria-label="子任务清单"
    @click.stop
  >
    <ul class="m-0 flex list-none flex-col divide-y divide-line-soft/70 p-0">
      <li
        v-for="task in visibleTasks"
        :key="task.id"
        class="inline-task-row flex min-w-0 items-center gap-2.5 py-1.5"
      >
        <div v-if="!readonly" class="flex-none pt-0.5" @click.stop>
          <UiCheckbox
            :checked="task.status === 'completed'"
            :disabled="isTaskBusy(task.id)"
            :aria-label="
              task.status === 'completed'
                ? `恢复子任务为待办：${task.title}`
                : `标记子任务完成：${task.title}`
            "
            @update:checked="(checked) => handleCheckboxToggle(task, checked)"
          />
        </div>
        <span
          v-else
          class="size-2 flex-none rounded-full"
          :class="TASK_STATUS_DOT_CLASSES[task.status]"
          aria-hidden="true"
        />

        <div class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <UiText
            level="support"
            tag="span"
            class="min-w-0 break-words"
            :class="
              task.status === 'completed' ? 'text-muted! line-through' : 'text-ink!'
            "
          >
            {{ task.title }}
          </UiText>
          <UiText
            v-if="task.dueAt"
            level="meta"
            tag="span"
            class="flex-none text-muted! tabular-nums"
          >
            截止 {{ formatPlanDateTime(task.dueAt) }}
          </UiText>
          <UiText
            v-if="task.assigneeEmail"
            level="meta"
            tag="span"
            class="truncate text-muted!"
          >
            {{ task.assigneeEmail }}
          </UiText>
        </div>

        <button
          v-if="!readonly"
          type="button"
          class="inline-task-row__status ui-type-meta inline-flex flex-none cursor-pointer items-center gap-1.5 rounded-tag border border-transparent bg-transparent px-1.5 py-0.5 text-muted-strong transition-colors duration-120 hover:border-line hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="isTaskBusy(task.id)"
          :aria-label="`切换子任务状态：${task.title}，当前${PLAN_TASK_STATUS_LABELS[task.status]}`"
          @click.stop="handleCycleStatus(task)"
        >
          <span
            class="size-1.5 rounded-full"
            :class="TASK_STATUS_DOT_CLASSES[task.status]"
            aria-hidden="true"
          />
          <span>{{ PLAN_TASK_STATUS_LABELS[task.status] }}</span>
        </button>
        <span
          v-else
          class="ui-type-meta flex-none text-muted!"
        >
          {{ PLAN_TASK_STATUS_LABELS[task.status] }}
        </span>
      </li>
    </ul>

    <div
      class="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft/70 pt-1.5"
    >
      <button
        v-if="hasOverflow"
        type="button"
        class="inline-task-list__more ui-type-meta cursor-pointer border-0 bg-transparent p-0 text-accent transition-opacity duration-120 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        :aria-expanded="showAll"
        @click.stop="showAll = !showAll"
      >
        {{ showAll ? '收起部分任务' : `展开剩余 ${hiddenCount} 项` }}
      </button>
      <span v-else class="ui-type-meta text-muted! tabular-nums">
        共 {{ orderedTasks.length }} 项子任务
      </span>

      <button
        type="button"
        class="inline-task-list__manage ui-type-meta cursor-pointer border-0 bg-transparent p-0 text-muted-strong transition-colors duration-120 hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        @click.stop="emit('open-drawer')"
      >
        {{ readonly ? '查看详情' : '在抽屉中管理' }}
      </button>
    </div>
  </div>
</template>
