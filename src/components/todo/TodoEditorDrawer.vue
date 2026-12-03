<script setup lang="ts">
//个人 Todo 新建与编辑抽屉
//二期切后端仓储即可，本组件无需改动

import { computed, nextTick, reactive, ref, watch } from 'vue'
import {
  UiAlert,
  UiButton,
  UiDrawer,
  UiForm,
  UiFormItem,
  UiInput,
  UiSelect,
  UiText,
  type FormInst,
  type FormRules,
  type UiSelectOption,
} from 'photstatt-ui'
import { UiDateTimePicker } from 'photstatt-ui/date-picker'

import { PlanRepositoryError } from '@/repositories/plan-repository'
import { useTodoStore } from '@/stores/todo'
import {
  PLAN_STATUS_LABELS,
  PLAN_STATUSES,
  type PersonalPlan,
  type PersonalPlanInput,
  type PlanStatus,
} from '@/types/TodoConstant'
import { isPlanStatus, normalizeNote, normalizeTitle } from '@/utils/plan'
import { defaultPlanRange, floorToFiveMinutes, isValidPlanRange } from '@/utils/time'

//标题备注长度上限与时间步长常量
const MAX_TITLE_LENGTH = 200
const MAX_NOTE_LENGTH = 2000
const MINUTE_STEP = 5

//声明抽屉开关、目标计划与回调事件
const props = defineProps<{
  show: boolean
  plan: PersonalPlan | null
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  saved: [plan: PersonalPlan, mode: 'create' | 'edit']
}>()

//初始化 Store、表单引用与提交状态
const todoStore = useTodoStore()
const formRef = ref<FormInst | null>(null)
const submitting = ref(false)
const submitError = ref('')

//生成四态下拉选项
const statusOptions: UiSelectOption[] = PLAN_STATUSES.map((status) => ({
  label: PLAN_STATUS_LABELS[status],
  value: status,
}))

//定义表单响应式字段
const form = reactive<{
  title: string
  note: string
  startAt: number | null
  endAt: number | null
  status: PlanStatus
}>({
  title: '',
  note: '',
  startAt: null,
  endAt: null,
  status: 'not_started',
})

//按新建或编辑模式派生标题与按钮文案
const isEditMode = computed(() => props.plan !== null)
const drawerEyebrow = computed(() => (isEditMode.value ? 'EDIT PLAN' : 'NEW PLAN'))
const drawerTitle = computed(() => (isEditMode.value ? '编辑个人计划' : '新建个人计划'))
const submitLabel = computed(() => (isEditMode.value ? '保存修改' : '创建计划'))

//按实际字符数统计长度
function charLength(value: string): number {
  return [...value].length
}
//用展开运算符按码点计数，避免 emoji 等字符算错长度

//打开抽屉时按模式重置表单并清校验
async function syncFormFromProps(): Promise<void> {
  submitError.value = ''

  if (props.plan) {
    form.title = props.plan.title
    form.note = props.plan.note
    form.startAt = props.plan.startAt
    form.endAt = props.plan.endAt
    form.status = props.plan.status
  } else {
    const range = defaultPlanRange()
    form.title = ''
    form.note = ''
    form.startAt = range.startAt
    form.endAt = range.endAt
    form.status = 'not_started'
  }

  await nextTick()
  formRef.value?.restoreValidation()
}

watch(
  [() => props.show, () => props.plan],
  ([visible]) => {
    if (!visible) return
    void syncFormFromProps()
  },
  { immediate: true },
)
//仅打开时同步，避免关闭动画期间界面文字闪烁

//定义表单各字段校验规则
const rules: FormRules = {
  title: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const normalized = typeof value === 'string' ? normalizeTitle(value) : ''
        const length = charLength(normalized)
        if (length < 1) return new Error('请输入计划标题')
        if (length > MAX_TITLE_LENGTH) {
          return new Error(`标题不能超过 ${MAX_TITLE_LENGTH} 个字符`)
        }
        return true
      },
    },
  ],
  startAt: [
    {
      required: true,
      trigger: ['change', 'blur'],
      validator: (_rule, value) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          return new Error('请选择开始时间')
        }
        return true
      },
    },
  ],
  endAt: [
    {
      required: true,
      trigger: ['change', 'blur'],
      validator: (_rule, value) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          return new Error('请选择结束时间')
        }
        if (typeof form.startAt === 'number' && Number.isFinite(form.startAt)) {
          const flooredStart = floorToFiveMinutes(form.startAt)
          const flooredEnd = floorToFiveMinutes(value)
          if (!isValidPlanRange(flooredStart, flooredEnd)) {
            return new Error('结束时间必须晚于开始时间（按 5 分钟刻度计算）')
          }
        }
        return true
      },
    },
  ],
  status: [
    {
      required: true,
      trigger: ['change', 'blur'],
      validator: (_rule, value) => {
        if (!isPlanStatus(value)) {
          return new Error('请选择合法的计划状态')
        }
        return true
      },
    },
  ],
  note: [
    {
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const normalized = typeof value === 'string' ? normalizeNote(value) : ''
        if (charLength(normalized) > MAX_NOTE_LENGTH) {
          return new Error(`备注不能超过 ${MAX_NOTE_LENGTH} 个字符`)
        }
        return true
      },
    },
  ],
}
//时间先后先按 5 分钟取整再比较，和仓储落盘口径一致

//开始时间变动时重验结束时间
watch(
  () => form.startAt,
  () => {
    if (!props.show || form.endAt === null) return
    void formRef.value?.validate(undefined, ['endAt']).catch(() => {})
  },
)
//防止用户改早开始时间后结束时间仍滞留红字报错

//将下拉返回值收窄为合法状态
function handleStatusChange(value: unknown): void {
  submitError.value = ''
  if (isPlanStatus(value)) {
    form.status = value
  }
}
//UiSelect 回调类型为 SelectValueOrArray，这里通过类型守卫安全赋值

//处理抽屉显隐并拦截提交中关闭
function handleShowChange(nextShow: boolean): void {
  if (submitting.value && !nextShow) return
  emit('update:show', nextShow)
}

function handleCancel(): void {
  handleShowChange(false)
}

//校验并将用户输入规范化后提交保存
async function handleSubmit(): Promise<void> {
  if (submitting.value) return
  submitError.value = ''

  try {
    await formRef.value?.validate()
  } catch {
    return
  }

  if (form.startAt === null || form.endAt === null) {
    submitError.value = '请选择完整的开始和结束时间'
    return
  }

  const input: PersonalPlanInput = {
    title: normalizeTitle(form.title),
    note: normalizeNote(form.note),
    startAt: floorToFiveMinutes(form.startAt),
    endAt: floorToFiveMinutes(form.endAt),
    status: form.status,
  }

  submitting.value = true
  try {
    if (props.plan) {
      const updated = await todoStore.update(props.plan.id, input)
      emit('saved', updated, 'edit')
    } else {
      const created = await todoStore.create(input)
      emit('saved', created, 'create')
    }
    emit('update:show', false)
  } catch (error: unknown) {
    submitError.value =
      error instanceof PlanRepositoryError ? error.message : '保存计划失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
//落盘成功才关抽屉，存储异常时保留输入并展示报错
</script>

<template>
  <UiDrawer
    :show="show"
    :eyebrow="drawerEyebrow"
    :title="drawerTitle"
    placement="right"
    width="min(30rem, 100vw)"
    :close-on-esc="!submitting"
    :close-on-mask-click="!submitting"
    :show-close="!submitting"
    @update:show="handleShowChange"
  >
    <div class="editor-body">
      <UiAlert
        v-if="submitError"
        class="editor-error"
        type="error"
        title="无法保存计划"
        :description="submitError"
      />

      <UiForm
        ref="formRef"
        :model="form"
        :rules="rules"
        label-placement="top"
        :disabled="submitting"
        @submit.prevent="handleSubmit"
      >
        <UiFormItem label="标题" path="title" required>
          <UiInput
            v-model="form.title"
            :maxlength="MAX_TITLE_LENGTH"
            clearable
            placeholder="请输入计划标题（1–200 字）"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiFormItem label="开始时间" path="startAt" required>
          <UiDateTimePicker
            v-model="form.startAt"
            :minute-step="MINUTE_STEP"
            clearable
            placeholder="请选择开始时间"
            trigger-label="开始时间"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiFormItem label="结束时间" path="endAt" required>
          <UiDateTimePicker
            v-model="form.endAt"
            :minute-step="MINUTE_STEP"
            clearable
            placeholder="请选择结束时间"
            trigger-label="结束时间"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>

        <UiText level="support" tag="p" class="editor-hint">
          起止时间按 5 分钟刻度向下取整，且结束时间必须晚于开始时间。
        </UiText>

        <UiFormItem label="状态" path="status" required>
          <UiSelect
            :value="form.status"
            :options="statusOptions"
            placeholder="请选择计划状态"
            @update:value="handleStatusChange"
          />
        </UiFormItem>

        <UiFormItem label="备注" path="note">
          <UiInput
            v-model="form.note"
            type="textarea"
            :maxlength="MAX_NOTE_LENGTH"
            show-count
            :autosize="{ minRows: 3, maxRows: 6 }"
            placeholder="补充背景、范围或注意事项（可选，最多 2000 字）"
            @update:model-value="submitError = ''"
          />
        </UiFormItem>
      </UiForm>
    </div>

    <template #footer>
      <div class="editor-footer">
        <UiButton attr-type="button" secondary :disabled="submitting" @click="handleCancel">
          取消
        </UiButton>
        <UiButton attr-type="button" type="primary" :loading="submitting" @click="handleSubmit">
          {{ submitLabel }}
        </UiButton>
      </div>
    </template>
  </UiDrawer>
</template>

<style scoped>
.editor-body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-4);
}

.editor-error {
  margin-bottom: var(--ui-space-1);
}

.editor-hint {
  margin: 0 0 var(--ui-space-4);
  color: color-mix(in srgb, var(--ui-color-text-on-dark) 72%, transparent);
}

.editor-footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--ui-space-3);
  width: 100%;
}
</style>
