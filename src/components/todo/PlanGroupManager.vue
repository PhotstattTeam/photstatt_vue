<script setup lang="ts">
//个人计划组管理弹窗：支持自建计划组的新增、重命名、上下排序与删除
//删除计划组不删除组内计划，原组内计划自动归入“未分组”；二期保留弹窗交互不动。

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  UiAlert,
  UiButton,
  UiEmpty,
  UiIcon,
  UiInput,
  UiModal,
  UiTag,
  UiText,
} from 'photstatt-ui'

import { PlanGroupRepositoryError } from '@/repositories/plan-repository'
import { useAuthStore } from '@/stores/auth'
import { useTodoStore } from '@/stores/todo'
import { MAX_PLAN_GROUP_COUNT, MAX_PLAN_GROUP_NAME_LENGTH } from '@/types/TodoConstant'
import { countCodePoints } from '@/utils/account-rules'

//定义弹窗显隐属性、事件与 Store 实例
const props = defineProps<{
  show: boolean
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
}>()

const authStore = useAuthStore()
const todoStore = useTodoStore()
let isUnmounted = false

onBeforeUnmount(() => {
  isUnmounted = true
})

//维护新建/重命名/内联删除确认草稿、防重入锁与错误反馈
const newGroupName = ref('')
const editingId = ref<string | null>(null)
const editingName = ref('')
const confirmingDeleteId = ref<string | null>(null)
const busyAction = ref<'create' | 'rename' | 'move' | 'remove' | null>(null)
const busy = computed(() => busyAction.value !== null)
const actionError = ref('')
let mutationSeq = 0
let renameInputRef: { focus?: () => void } | null = null

function setRenameInputRef(groupId: string, el: unknown): void {
  if (editingId.value !== groupId) return
  renameInputRef =
    el && typeof el === 'object' && 'focus' in el && typeof (el as { focus?: unknown }).focus === 'function'
      ? (el as { focus: () => void })
      : null
}

//拦截中文输入法组合态回车，避免确认候选词时误提交新建计划组
function handleCreateEnter(event: KeyboardEvent): void {
  if (event.isComposing) {
    event.preventDefault()
  }
}

//统计每个自建计划组下的计划数量
const planCountByGroupId = computed(() => {
  const counts = new Map<string, number>()
  for (const plan of todoStore.plans) {
    if (!plan.groupId) continue
    counts.set(plan.groupId, (counts.get(plan.groupId) ?? 0) + 1)
  }
  return counts
})

const ungroupedCount = computed(() => {
  let count = 0
  for (const plan of todoStore.plans) {
    if (!plan.groupId || !todoStore.groupMap.has(plan.groupId)) {
      count += 1
    }
  }
  return count
})

const reachedMaxGroups = computed(() => todoStore.groups.length >= MAX_PLAN_GROUP_COUNT)

//弹窗打开/关闭或切号时作废在途序号并重置全部草稿、报错与忙碌锁
watch([() => props.show, () => authStore.currentEmail], ([visible]) => {
  actionError.value = ''
  if (!visible) {
    mutationSeq += 1
    busyAction.value = null
    newGroupName.value = ''
    editingId.value = null
    editingName.value = ''
    confirmingDeleteId.value = null
    return
  }
  mutationSeq += 1
  busyAction.value = null
  void todoStore.loadGroups({ silent: true }).catch(() => {})
})

//弹窗开关控制与统一错误文案格式化
function handleShowChange(nextShow: boolean): void {
  if (busy.value && !nextShow) return
  emit('update:show', nextShow)
}
//异步写操作进行中拦截遮罩/ESC 关闭，防止请求未落盘时丢失错误反馈

function formatError(error: unknown, fallback: string): string {
  if (error instanceof PlanGroupRepositoryError) {
    return error.message
  }
  return error instanceof Error && error.message.trim() ? error.message.trim() : fallback
}

//校验并创建新的自建计划组
async function handleCreate(): Promise<void> {
  if (busy.value) return
  actionError.value = ''
  const trimmed = newGroupName.value.trim()
  if (!trimmed) {
    actionError.value = '请输入计划组名称'
    return
  }
  if (countCodePoints(trimmed) > MAX_PLAN_GROUP_NAME_LENGTH) {
    actionError.value = `计划组名称不能超过 ${MAX_PLAN_GROUP_NAME_LENGTH} 个字符`
    return
  }

  const seq = ++mutationSeq
  const emailSnapshot = authStore.currentEmail
  busyAction.value = 'create'
  try {
    await todoStore.createGroup(trimmed)
    if (isUnmounted || seq !== mutationSeq || authStore.currentEmail !== emailSnapshot) return
    newGroupName.value = ''
  } catch (error: unknown) {
    if (isUnmounted || seq !== mutationSeq || authStore.currentEmail !== emailSnapshot) return
    actionError.value = formatError(error, '创建计划组失败，请稍后重试')
  } finally {
    if (seq === mutationSeq) {
      busyAction.value = null
    }
  }
}

//进入/取消/确认计划组内联重命名
function startRename(id: string, currentName: string): void {
  actionError.value = ''
  confirmingDeleteId.value = null
  editingId.value = id
  editingName.value = currentName
  void nextTick(() => {
    renameInputRef?.focus?.()
  })
}

function cancelRename(): void {
  actionError.value = ''
  editingId.value = null
  editingName.value = ''
  renameInputRef = null
}

//拦截中文输入法组合态回车，避免确认候选词时误提交重命名
function handleRenameEnter(id: string, event: KeyboardEvent): void {
  if (event.isComposing) return
  event.preventDefault()
  void confirmRename(id)
}

async function confirmRename(id: string): Promise<void> {
  if (busy.value) return
  actionError.value = ''
  const trimmed = editingName.value.trim()
  if (!trimmed) {
    actionError.value = '计划组名称不能为空'
    return
  }
  if (countCodePoints(trimmed) > MAX_PLAN_GROUP_NAME_LENGTH) {
    actionError.value = `计划组名称不能超过 ${MAX_PLAN_GROUP_NAME_LENGTH} 个字符`
    return
  }

  const seq = ++mutationSeq
  const emailSnapshot = authStore.currentEmail
  busyAction.value = 'rename'
  try {
    await todoStore.renameGroup(id, trimmed)
    if (isUnmounted || seq !== mutationSeq || authStore.currentEmail !== emailSnapshot) return
    editingId.value = null
    editingName.value = ''
  } catch (error: unknown) {
    if (isUnmounted || seq !== mutationSeq || authStore.currentEmail !== emailSnapshot) return
    actionError.value = formatError(error, '重命名计划组失败，请稍后重试')
  } finally {
    if (seq === mutationSeq) {
      busyAction.value = null
    }
  }
}

//上下调整自建计划组展示顺序
async function handleMove(id: string, direction: 'up' | 'down'): Promise<void> {
  if (busy.value) return
  actionError.value = ''
  const seq = ++mutationSeq
  const emailSnapshot = authStore.currentEmail
  busyAction.value = 'move'
  try {
    await todoStore.moveGroup(id, direction)
  } catch (error: unknown) {
    if (isUnmounted || seq !== mutationSeq || authStore.currentEmail !== emailSnapshot) return
    actionError.value = formatError(error, '调整计划组顺序失败，请稍后重试')
  } finally {
    if (seq === mutationSeq) {
      busyAction.value = null
    }
  }
}

//内联两步确认删除计划组（避免深色模态框上叠层弹出白色气泡）
function requestRemove(id: string): void {
  if (busy.value) return
  actionError.value = ''
  editingId.value = null
  editingName.value = ''
  confirmingDeleteId.value = id
}

function cancelRemove(): void {
  if (busy.value) return
  confirmingDeleteId.value = null
}

//二次确认后删除计划组并把原组内计划归入“未分组”
async function handleRemove(id: string): Promise<boolean> {
  if (busy.value) return false
  actionError.value = ''
  const seq = ++mutationSeq
  const emailSnapshot = authStore.currentEmail
  busyAction.value = 'remove'
  try {
    await todoStore.removeGroup(id)
    if (isUnmounted || seq !== mutationSeq || authStore.currentEmail !== emailSnapshot) return true
    if (editingId.value === id) {
      editingId.value = null
      editingName.value = ''
    }
    if (confirmingDeleteId.value === id) {
      confirmingDeleteId.value = null
    }
    return true
  } catch (error: unknown) {
    if (isUnmounted || seq !== mutationSeq || authStore.currentEmail !== emailSnapshot) return false
    actionError.value = formatError(error, '删除计划组失败，请稍后重试')
    return false
  } finally {
    if (seq === mutationSeq) {
      busyAction.value = null
    }
  }
}
</script>

<template>
  <UiModal
    :show="show"
    eyebrow="PLAN GROUPS"
    title="管理个人计划组"
    width="min(34rem, 94vw)"
    :close-on-esc="!busy"
    :close-on-mask-click="!busy"
    :show-close="!busy"
    @update:show="handleShowChange"
  >
    <div class="flex flex-col gap-4" @click.stop>
      <UiText level="support" tag="p" class="m-0 text-on-dark/72! tabular-nums">
        删除计划组不会删除组内计划（当前未分组 {{ ungroupedCount }} 条）。
      </UiText>

      <UiAlert v-if="actionError" type="error" title="操作未完成" :description="actionError" />

      <form class="flex items-center gap-2 max-[480px]:flex-col max-[480px]:items-stretch" @submit.prevent="handleCreate">
        <div class="min-w-0 flex-1">
          <UiInput
            v-model="newGroupName"
            :maxlength="MAX_PLAN_GROUP_NAME_LENGTH"
            clearable
            :disabled="busy || reachedMaxGroups"
            placeholder="输入新计划组名称（如：日常计划）"
            :input-props="{ 'aria-label': '新计划组名称' }"
            @update:model-value="actionError = ''"
            @keydown.enter="handleCreateEnter"
          />
        </div>
        <UiButton
          attr-type="submit"
          type="primary"
          :loading="busyAction === 'create'"
          :disabled="busy || reachedMaxGroups || !newGroupName.trim()"
        >
          新建计划组
        </UiButton>
      </form>

      <UiEmpty
        v-if="todoStore.groups.length === 0"
        size="small"
        description="还没有自建计划组，可先新建一个分组归类个人计划。"
      />

      <ul
        v-else
        class="m-0 flex list-none flex-col divide-y divide-on-dark/12 border border-on-dark/20 bg-on-dark/4 p-0"
        aria-label="个人计划组列表"
      >
        <li
          v-for="(group, index) in todoStore.groups"
          :key="group.id"
          class="plan-group-row flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
        >
          <div v-if="editingId === group.id" class="flex min-w-0 flex-1 items-center gap-2">
            <UiInput
              :ref="(el) => setRenameInputRef(group.id, el)"
              v-model="editingName"
              size="small"
              :maxlength="MAX_PLAN_GROUP_NAME_LENGTH"
              :disabled="busy"
              :input-props="{ 'aria-label': `重命名计划组 ${group.name}` }"
              @update:model-value="actionError = ''"
              @keydown.enter="handleRenameEnter(group.id, $event)"
              @keydown.esc.prevent.stop="cancelRename"
            />
            <UiButton
              attr-type="button"
              size="small"
              type="primary"
              :loading="busyAction === 'rename'"
              :disabled="busy || !editingName.trim()"
              @click="confirmRename(group.id)"
            >
              保存
            </UiButton>
            <UiButton attr-type="button" size="small" secondary :disabled="busy" @click="cancelRename">
              取消
            </UiButton>
          </div>

          <div
            v-else-if="confirmingDeleteId === group.id"
            class="flex w-full flex-wrap items-center justify-between gap-2"
            role="group"
            :aria-label="`确认删除计划组 ${group.name}`"
          >
            <UiText level="support" tag="span" class="min-w-0 flex-1 text-on-dark/90!">
              删除「{{ group.name }}」？原组内计划将归入“未分组”。
            </UiText>
            <div class="flex flex-none items-center gap-2">
              <UiButton
                attr-type="button"
                size="small"
                secondary
                :disabled="busy"
                @click="cancelRemove"
              >
                取消
              </UiButton>
              <UiButton
                attr-type="button"
                size="small"
                type="error"
                :loading="busyAction === 'remove'"
                @click="handleRemove(group.id)"
              >
                确认删除
              </UiButton>
            </div>
          </div>

          <template v-else>
            <div class="flex min-w-0 flex-1 items-center gap-2">
              <UiText level="body" tag="span" class="truncate font-semibold text-on-dark!">
                {{ group.name }}
              </UiText>
              <UiTag size="small" type="default" class="tabular-nums">
                {{ planCountByGroupId.get(group.id) ?? 0 }} 条
              </UiTag>
            </div>

            <div class="flex flex-none items-center gap-1">
              <UiButton
                attr-type="button"
                size="small"
                tertiary
                :disabled="busy || index === 0"
                :aria-label="`上移计划组：${group.name}`"
                @click="handleMove(group.id, 'up')"
              >
                <template #icon>
                  <UiIcon name="arrow-up" :size="14" />
                </template>
              </UiButton>
              <UiButton
                attr-type="button"
                size="small"
                tertiary
                :disabled="busy || index === todoStore.groups.length - 1"
                :aria-label="`下移计划组：${group.name}`"
                @click="handleMove(group.id, 'down')"
              >
                <template #icon>
                  <UiIcon name="arrow-down" :size="14" />
                </template>
              </UiButton>
              <UiButton
                attr-type="button"
                size="small"
                secondary
                :disabled="busy"
                @click="startRename(group.id, group.name)"
              >
                重命名
              </UiButton>
              <UiButton
                attr-type="button"
                size="small"
                type="error"
                tertiary
                :disabled="busy"
                @click="requestRemove(group.id)"
              >
                删除
              </UiButton>
            </div>
          </template>
        </li>
      </ul>
    </div>

    <template #footer>
      <div class="flex w-full justify-end" @click.stop>
        <UiButton attr-type="button" secondary :disabled="busy" @click="handleShowChange(false)">
          完成
        </UiButton>
      </div>
    </template>
  </UiModal>
</template>
