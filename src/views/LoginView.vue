<script setup lang="ts">
//本地账号登录页：校验表单、失败 2 次后触发人机验证并完成登录跳转
//二期接后端时删掉本地提示、预填按钮，并替换为后端认证与验证接口

import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue'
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
  type InputInst,
} from 'photstatt-ui'

import CaptchaDialog from '@/components/captcha/CaptchaDialog.vue'
import AuthCardLayout from '@/components/common/AuthCardLayout.vue'
import { useCaptchaChallenge } from '@/composables/use-captcha-challenge'
import { DEMO_ACCOUNT, DEMO_ACCOUNT_PASSWORD } from '@/repositories/local-account-repository'
import { resolveSafeRedirect, withRedirectQuery } from '@/router/redirect'
import { captchaGateService } from '@/services/captcha'
import { AuthError, useAuthStore } from '@/stores/auth'
import {
  createEmailRules,
  createLoginPasswordRules,
  MAX_EMAIL_LENGTH,
  normalizeEmail,
} from '@/utils/account-rules'

//初始化路由、认证 Store、消息与表单状态
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const message = useMessage()

const formRef = ref<FormInst | null>(null)
const passwordInputRef = ref<InputInst | null>(null)
const submitError = ref('')
const submitting = ref(false)
const isBusy = computed(() => submitting.value || auth.loading)
let isUnmounted = false

onBeforeUnmount(() => {
  isUnmounted = true
})

const form = reactive({
  email: '',
  password: '',
})

const normalizedEmail = computed(() => normalizeEmail(form.email))
const captcha = useCaptchaChallenge({
  purpose: 'login',
  email: () => normalizedEmail.value,
})

//是否已持有当前邮箱的有效验证凭证
const hasLoginTicket = computed(() =>
  Boolean(normalizedEmail.value && captcha.hasValidTicket(normalizedEmail.value)),
)

//透传 redirect 参数到注册页链接
const registerLink = computed(() => withRedirectQuery('/register', route.query.redirect))
//确保用户去注册完成后仍可回到原目标页

//定义邮箱与密码字段校验规则（登录密码仅校验非空，避免前端硬拦历史密码）
const rules: FormRules = {
  email: createEmailRules(),
  password: createLoginPasswordRules(),
}

//预填内置演示账号，不自动提交
function fillDemoAccount(): void {
  form.email = DEMO_ACCOUNT.email
  form.password = DEMO_ACCOUNT_PASSWORD
  submitError.value = ''
  formRef.value?.restoreValidation()
}

//人机验证通过后收起弹窗、不自动登录、聚焦密码框
async function handleCaptchaVerified(): Promise<void> {
  if (isUnmounted) return
  message.success('验证通过，请确认密码后点击登录')
  await nextTick()
  if (isUnmounted) return
  passwordInputRef.value?.focus()
}

//校验表单并在需要时先通过人机验证，再调用认证 Store 完成登录
async function handleSubmit(): Promise<void> {
  if (isBusy.value || captcha.sheetOpen.value) return
  submitting.value = true
  submitError.value = ''

  try {
    try {
      await formRef.value?.validate()
    } catch {
      return
    }
    if (isUnmounted) return

    const email = normalizedEmail.value
    const needsChallenge = captchaGateService.isLoginChallengeRequired(email)
    let consumedTicket = false

    if (needsChallenge) {
      if (!captcha.hasValidTicket(email)) {
        await captcha.openFor(email)
        if (!isUnmounted && captcha.sheetOpen.value && !captcha.isRateLimited.value) {
          message.info('连续登录失败已达 2 次，请先完成人机验证')
        }
        return
      }

      consumedTicket = captcha.consumeTicket(email)
      if (!consumedTicket) {
        await captcha.openFor(email)
        if (!isUnmounted && captcha.sheetOpen.value) {
          message.warning('验证凭证已失效，请重新完成人机验证')
        }
        return
      }
    }

    try {
      await auth.login(form.email, form.password)
      if (isUnmounted) return
      captchaGateService.clearLoginFailures(email)
      captcha.invalidateTicket()
      message.success('登录成功')
      const target = resolveSafeRedirect(route.query.redirect)
      await router.replace(target)
    } catch (error: unknown) {
      if (isUnmounted) return
      if (error instanceof AuthError && error.code === 'REQUEST_ABORTED') {
        return
      }

      if (error instanceof AuthError && error.code === 'INVALID_CREDENTIALS') {
        captchaGateService.recordLoginFailure(email)
        submitError.value = error.message
        if (consumedTicket) {
          message.error('密码错误，验证凭证已作废，下次登录需重新验证')
        }
        return
      }

      submitError.value = error instanceof AuthError ? error.message : '登录失败，请稍后重试'
    }
  } finally {
    submitting.value = false
  }
}
//用 router.replace 替换历史记录，避免登录后按浏览器后退回到登录页
</script>

<template>
  <AuthCardLayout
    title="登录账号"
    description="使用本地账号登录，管理你的个人 Todo 计划。"
  >
        <UiAlert
          class="mt-5"
          type="info"
          title="本地演示账号"
          description="当前版本不连接后端，账号与计划仅保存在本机浏览器本地存储中；连续输错 2 次密码后将触发图像验证，未通过验证前无法直接登录。"
        />

        <UiAlert
          v-if="hasLoginTicket"
          class="mt-4"
          type="success"
          title="人机验证已通过"
          description="已获得一次性验证凭证，请确认密码后点击登录。"
        />

        <UiAlert
          v-if="submitError"
          class="mt-4"
          type="error"
          title="登录未通过"
          :description="submitError"
        />

        <UiForm
          ref="formRef"
          :model="form"
          :rules="rules"
          label-placement="top"
          :disabled="isBusy"
          @submit.prevent="handleSubmit"
        >
          <UiFormItem label="邮箱" path="email" required>
            <UiInput
              v-model="form.email"
              type="email"
              :maxlength="MAX_EMAIL_LENGTH"
              clearable
              placeholder="请输入邮箱，例如 demo@photstatt.local"
              :input-props="{ autocomplete: 'email' }"
              @update:model-value="submitError = ''"
            />
          </UiFormItem>

          <UiFormItem label="密码" path="password" required>
            <UiInput
              ref="passwordInputRef"
              v-model="form.password"
              type="password"
              show-password-on="click"
              placeholder="请输入密码（至少 8 字节）"
              :input-props="{ autocomplete: 'current-password' }"
              @update:model-value="submitError = ''"
            />
          </UiFormItem>

          <div class="mt-4 flex flex-col gap-3">
            <UiButton type="primary" attr-type="submit" block :loading="isBusy">
              登录
            </UiButton>
            <UiButton
              attr-type="button"
              secondary
              block
              :disabled="isBusy"
              @click="fillDemoAccount"
            >
              填入演示账号
            </UiButton>
          </div>
        </UiForm>

        <template #footer>
          <UiText level="support" tag="span">还没有本地账号？</UiText>
          <RouterLink
            class="ui-type-support text-accent! no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            :to="registerLink"
          >
            去注册
          </RouterLink>
        </template>

        <template #overlay>
          <CaptchaDialog
            :captcha="captcha"
            eyebrow="LOGIN VERIFICATION"
            submit-label="验证"
            @verified="handleCaptchaVerified"
          />
        </template>
  </AuthCardLayout>
</template>
