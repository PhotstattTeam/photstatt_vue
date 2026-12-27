<script setup lang="ts">
//个人计划组管理弹窗：支持自建计划组的新增、重命名、上下排序与删除
//删除计划组不删除组内计划，原组内计划自动归入“未分组”；二期保留弹窗交互不动。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  UiAlert,
  UiButton,
  UiEmpty,
  UiIcon,
  UiInput,
  UiModal,
  UiPopconfirm,
  UiTag,
  UiText,
  useMessage,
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
const message = useMessage()
let isUnmounted = false

onBeforeUnmount(() => {
  isUnmounted = true
})

//维护新建/重命名草稿、防重入锁与错误反馈
const newGroupName = ref('')
const editingId = ref<string | null>(null)
const editingName = ref('')
const busy = ref(false)
const actionError = ref('')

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

//弹窗打开/关闭时重置草稿与报错
watch(
  () => props.show,
  (visible) => {
    actionError.value = ''
    if (!visible) {
      newGroupName.value = ''
      editingId.value = null
      editingName.value = ''
      return
    }
    void todoStore.loadGroups({ silent: true }).catch(() => {})
  },
)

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

  const emailSnapshot = authStore.currentEmail
  busy.value = true
  try {
    await todoStore.createGroup(trimmed)
    if (isUnmounted || authStore.currentEmail !== emailSnapshot) return
    newGroupName.value = ''
    message.success('计划组已创建')
  } catch (error: unknown) {
    if (isUnmounted || authStore.currentEmail !== emailSnapshot) return
    actionError.value = formatError(error, '创建计划组失败，请稍后重试')
  } finally {
    busy.value = false
  }
}

//进入/取消/确认计划组内联重命名
function startRename(id: string, currentName: string): void {
  actionError.value = ''
  editingId.value = id
  editingName.value = currentName
}

function cancelRename(): void {
  actionError.value = ''
  editingId.value = null
  editingName.value = ''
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

  const emailSnapshot = authStore.currentEmail
  busy.value = true
  try {
    await todoStore.renameGroup(id, trimmed)
    if (isUnmounted || authStore.currentEmail !== emailSnapshot) return
    editingId.value = null
    editingName.value = ''
    message.success('计划组已重命名')
  } catch (error: unknown) {
    if (isUnmounted || authStore.currentEmail !== emailSnapshot) return
    actionError.value = formatError(error, '重命名计划组失败，请稍后重试')
  } finally {
    busy.value = false
  }
}

//上下调整自建计划组展示顺序
async function handleMove(id: string, direction: 'up' | 'down'): Promise<void> {
  if (busy.value) return
  actionError.value = ''
  const emailSnapshot = authStore.currentEmail
  busy.value = true
  try {
    await todoStore.moveGroup(id, direction)
  } catch (error: unknown) {
    if (isUnmounted || authStore.currentEmail !== emailSnapshot) return
    actionError.value = formatError(error, '调整计划组顺序失败，请稍后重试')
  } finally {
    busy.value = false
  }
}

//二次确认后删除计划组并把原组内计划归入“未分组”
async function handleRemove(id: string): Promise<boolean> {
  if (busy.value) return false
  actionError.value = ''
  const emailSnapshot = authStore.currentEmail
  busy.value = true
  try {
    await todoStore.removeGroup(id)
    if (isUnmounted || authStore.currentEmail !== emailSnapshot) return true
    if (editingId.value === id) {
      editingId.value = null
      editingName.value = ''
    }
    message.success('计划组已删除，原组内计划已移入“未分组”')
    return true
  } catch (error: unknown) {
    if (isUnmounted || authStore.currentEmail !== emailSnapshot) return false
    actionError.value = formatError(error, '删除计划组失败，请稍后重试')
    return false
  } finally {
    busy.value = false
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
      <UiText level="support" tag="p" class="m-0 text-on-dark/72!">
        创建多个自建计划组（如“日常计划”“学习安排”）归类个人计划。删除计划组不会删除计划，原组内计划将自动移入“未分组”（当前未分组
        {{ ungroupedCount }} 条）。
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
          />
        </div>
        <UiButton
          attr-type="submit"
          type="primary"
          :loading="busy"
          :disabled="reachedMaxGroups || !newGroupName.trim()"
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
              v-model="editingName"
              size="small"
              :maxlength="MAX_PLAN_GROUP_NAME_LENGTH"
              :disabled="busy"
              :input-props="{ 'aria-label': `重命名计划组 ${group.name}` }"
              @keyup.enter="confirmRename(group.id)"
              @keydown.esc.prevent.stop="cancelRename"
            />
            <UiButton
              attr-type="button"
              size="small"
              type="primary"
              :disabled="busy || !editingName.trim()"
              @click="confirmRename(group.id)"
            >
              保存
            </UiButton>
            <UiButton attr-type="button" size="small" secondary :disabled="busy" @click="cancelRename">
              取消
            </UiButton>
          </div>

          <template v-else>
            <div class="flex min-w-0 flex-1 items-center gap-2">
              <UiText level="body" tag="span" class="truncate font-semibold text-on-dark!">
                {{ group.name }}
              </UiText>
              <UiTag size="small" type="default">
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
              <UiPopconfirm
                type="warning"
                :title="`删除计划组「${group.name}」？`"
                description="原组内计划将保留并自动归入“未分组”。"
                positive-text="确认删除"
                negative-text="取消"
                positive-button-type="error"
                :on-positive-click="() => handleRemove(group.id)"
              >
                <template #trigger>
                  <UiButton attr-type="button" size="small" type="error" tertiary :disabled="busy">
                    删除
                  </UiButton>
                </template>
              </UiPopconfirm>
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
