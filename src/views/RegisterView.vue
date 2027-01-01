<script setup lang="ts">
//本地账号注册页：表单校验通过后触发人机验证，验证通过自动消费一次性 ticket 完成注册并登录
//二期接后端时删掉本地演示说明文案并接入后端注册/验证接口

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  UiAlert,
  UiButton,
  UiForm,
  UiFormItem,
  UiInput,
  UiText,
  useMessage,
  type FormInst,
  type FormRules,
} from 'photstatt-ui'

import CaptchaDialog from '@/components/captcha/CaptchaDialog.vue'
import AuthCardLayout from '@/components/common/AuthCardLayout.vue'
import { useCaptchaChallenge } from '@/composables/use-captcha-challenge'
import { resolveSafeRedirect, withRedirectQuery } from '@/router/redirect'
import { AuthError, useAuthStore } from '@/stores/auth'
import {
  createDisplayNameRules,
  createEmailRules,
  createPasswordRules,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_EMAIL_LENGTH,
  normalizeEmail,
} from '@/utils/account-rules'

//初始化路由、认证 Store、消息与表单状态
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const message = useMessage()

const formRef = ref<FormInst | null>(null)
const submitError = ref('')
const submitting = ref(false)
const isBusy = computed(() => submitting.value || auth.loading)
let isUnmounted = false

onBeforeUnmount(() => {
  isUnmounted = true
})

const form = reactive({
  displayName: '',
  email: '',
  password: '',
  confirmPassword: '',
})

const normalizedEmail = computed(() => normalizeEmail(form.email))
const captcha = useCaptchaChallenge({
  purpose: 'register',
  email: () => normalizedEmail.value,
})

//透传 redirect 参数到登录页链接
const loginLink = computed(() => withRedirectQuery('/login', route.query.redirect))

//定义显示名、邮箱与密码字段校验规则
const rules: FormRules = {
  displayName: createDisplayNameRules(),
  email: createEmailRules(),
  password: createPasswordRules(),
  confirmPassword: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const raw = typeof value === 'string' ? value : ''
        if (!raw) return new Error('请再次输入密码')
        if (raw !== form.password) {
          return new Error('两次输入的密码不一致')
        }
        return true
      },
    },
  ],
}

//主密码变更时主动重验确认密码字段
watch(
  () => form.password,
  () => {
    if (!form.confirmPassword) return
    void formRef.value?.validate(undefined, ['confirmPassword']).catch(() => {})
  },
)
//避免修改主密码一致后，确认密码仍滞留错误提示

//消费一次性 ticket 并提交注册
async function submitRegistration(email: string): Promise<void> {
  if (isUnmounted || isBusy.value) return
  submitting.value = true

  try {
    const consumed = captcha.consumeTicket(email)
    if (!consumed) {
      await captcha.openFor(email)
      if (!isUnmounted && captcha.sheetOpen.value) {
        message.warning('验证凭证已失效，请重新完成人机验证')
      }
      return
    }

    try {
      await auth.register({
        displayName: form.displayName,
        email: form.email,
        password: form.password,
      })
      if (isUnmounted) return
      const target = resolveSafeRedirect(route.query.redirect)
      await router.replace(target)
    } catch (error: unknown) {
      if (isUnmounted) return
      if (error instanceof AuthError && error.code === 'REQUEST_ABORTED') {
        return
      }
      submitError.value = error instanceof AuthError ? error.message : '注册失败，请稍后重试'
    }
  } finally {
    submitting.value = false
  }
}

//人机验证通过后自动消费一次性 ticket 完成注册
async function handleCaptchaVerified(): Promise<void> {
  await submitRegistration(normalizedEmail.value)
}

//校验表单并在弹出验证通过后完成注册与自动登录
async function handleSubmit(): Promise<void> {
  if (isBusy.value || captcha.sheetOpen.value) return
  submitting.value = true
  submitError.value = ''

  let email = ''
  let shouldSubmitNow = false
  try {
    try {
      await formRef.value?.validate()
    } catch {
      return
    }
    if (isUnmounted) return

    email = normalizedEmail.value
    if (!captcha.hasValidTicket(email)) {
      await captcha.openFor(email)
      return
    }

    shouldSubmitNow = true
  } finally {
    submitting.value = false
  }

  if (isUnmounted) return
  if (shouldSubmitNow) {
    await submitRegistration(email)
  }
}
//AuthStore.register 内部已将用户输入规范化并写入会话，此处成功后直接跳转
</script>

<template>
  <AuthCardLayout
    title="创建本地账号"
    description="注册后会自动登录，并为该邮箱开辟独立的个人 Todo 空间。"
  >
        <UiAlert
          v-if="submitError"
          class="mt-4"
          type="error"
          title="注册未通过"
          :description="submitError"
        />

        <UiForm
          ref="formRef"
          class="mt-5"
          novalidate
          :model="form"
          :rules="rules"
          label-placement="top"
          :disabled="isBusy"
          @submit.prevent="handleSubmit"
        >
          <UiFormItem label="显示名" path="displayName" required>
            <UiInput
              v-model="form.displayName"
              :maxlength="MAX_DISPLAY_NAME_LENGTH"
              clearable
              placeholder="1–50 个字符，例如 Alice"
              :input-props="{ autocomplete: 'name' }"
              @update:model-value="submitError = ''"
            />
          </UiFormItem>

          <UiFormItem label="邮箱" path="email" required>
            <UiInput
              v-model="form.email"
              type="email"
              :maxlength="MAX_EMAIL_LENGTH"
              clearable
              placeholder="请输入邮箱地址"
              :input-props="{ autocomplete: 'email' }"
              @update:model-value="submitError = ''"
            />
          </UiFormItem>

          <UiFormItem label="密码" path="password" required>
            <UiInput
              v-model="form.password"
              type="password"
              show-password-on="click"
              placeholder="8–72 字节（约 8–72 个英文字符）"
              :input-props="{ autocomplete: 'new-password' }"
              @update:model-value="submitError = ''"
            />
          </UiFormItem>

          <UiFormItem label="确认密码" path="confirmPassword" required>
            <UiInput
              v-model="form.confirmPassword"
              type="password"
              show-password-on="click"
              placeholder="请再次输入密码"
              :input-props="{ autocomplete: 'new-password' }"
              @update:model-value="submitError = ''"
            />
          </UiFormItem>

          <div class="mt-4 flex flex-col gap-3">
            <UiButton type="primary" attr-type="submit" block :loading="isBusy">
              注册并登录
            </UiButton>
          </div>
        </UiForm>

        <UiText level="meta" tag="p" class="mt-4 mb-0 text-center text-muted!">
          本地演示账号仅保存在当前浏览器，清除站点数据后会丢失。
        </UiText>

        <template #footer>
          <UiText level="support" tag="span">已有本地账号？</UiText>
          <RouterLink
            class="ui-type-support text-accent! no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            :to="loginLink"
          >
            返回登录
          </RouterLink>
        </template>

        <template #overlay>
          <CaptchaDialog
            :captcha="captcha"
            eyebrow="REGISTER VERIFICATION"
            submit-label="验证并注册"
            @verified="handleCaptchaVerified"
          />
        </template>
  </AuthCardLayout>
</template>
