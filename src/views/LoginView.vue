<script setup lang="ts">
//本地账号登录页：校验表单、失败 2 次后触发人机验证并完成登录跳转
//二期接后端时删掉本地提示、预填按钮，并替换为后端认证与验证接口

import { computed, nextTick, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  UiAlert,
  UiButton,
  UiCard,
  UiForm,
  UiFormItem,
  UiInput,
  UiPage,
  UiText,
  UiTitle,
  useMessage,
  type FormInst,
  type FormRules,
  type InputInst,
} from 'photstatt-ui'

import ChallengeSheet from '@/components/captcha/ChallengeSheet.vue'
import ImageChallenge, { type ImageChallengeStatus } from '@/components/captcha/ImageChallenge.vue'
import { useCaptchaChallenge } from '@/composables/use-captcha-challenge'
import { resolveSafeRedirect } from '@/router/redirect'
import { captchaGateService } from '@/services/captcha'
import { AuthError, useAuthStore } from '@/stores/auth'
import { isPasswordLengthValid } from '@/utils/password'

//一期演示账号常量与邮箱校验规则
const DEMO_EMAIL = 'demo@photstatt.local'
const DEMO_PASSWORD = 'demo12345'
const MAX_EMAIL_LENGTH = 254
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
//二期接后端后连同“填入演示账号”按钮一并删除演示常量

//初始化路由、认证 Store、消息、人机验证与表单状态
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const message = useMessage()
const captcha = useCaptchaChallenge({ purpose: 'login' })

const formRef = ref<FormInst | null>(null)
const passwordInputRef = ref<InputInst | null>(null)
const submitError = ref('')

const form = reactive({
  email: '',
  password: '',
})

const normalizedEmail = computed(() => form.email.trim().toLowerCase())

//邮箱切换时立即作废之前签发的一次性 ticket，防止跨账号复用
watch(normalizedEmail, (next, prev) => {
  if (prev !== undefined && next !== prev) {
    captcha.invalidateTicket()
  }
})

//是否已持有当前邮箱的有效验证凭证
const hasLoginTicket = computed(() =>
  Boolean(normalizedEmail.value && captcha.hasValidTicket(normalizedEmail.value)),
)

//派生九宫格展示状态
const challengeStatus = computed<ImageChallengeStatus>(() => {
  if (captcha.isRateLimited.value) return 'rate-limited'
  if (captcha.loading.value) return 'loading'
  if (captcha.verifying.value) return 'verifying'
  if (captcha.loadError.value) return 'error'
  return 'ready'
})

//透传 redirect 参数到注册页链接
const registerLink = computed(() => {
  const redirect = route.query.redirect
  return typeof redirect === 'string' && redirect
    ? { path: '/register', query: { redirect } }
    : { path: '/register' }
})
//确保用户去注册完成后仍可回到原目标页

//定义邮箱与密码字段校验规则
const rules: FormRules = {
  email: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
        if (!normalized) return new Error('请输入邮箱地址')
        if (normalized.length > MAX_EMAIL_LENGTH || !BASIC_EMAIL_PATTERN.test(normalized)) {
          return new Error('请输入合法的邮箱地址')
        }
        return true
      },
    },
  ],
  password: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const raw = typeof value === 'string' ? value : ''
        if (!raw) return new Error('请输入密码')
        if (!isPasswordLengthValid(raw)) {
          return new Error('密码长度须为 8–72 字节')
        }
        return true
      },
    },
  ],
}

//预填内置演示账号，不自动提交
function fillDemoAccount(): void {
  form.email = DEMO_EMAIL
  form.password = DEMO_PASSWORD
  submitError.value = ''
  formRef.value?.restoreValidation()
}

//处理九宫格提交核验：通过后收起弹窗、不自动登录、聚焦密码框
async function handleVerifyChallenge(): Promise<void> {
  const result = await captcha.verify()

  if (result.ok) {
    message.success('验证通过，请确认密码后点击登录')
    await nextTick()
    passwordInputRef.value?.focus()
    return
  }

  if (result.reason === 'rate-limited') {
    message.error('连续选错次数过多，已暂时锁定，请稍后再试')
    return
  }

  if (result.reason === 'expired') {
    message.warning('验证题目已过期，已为你换一组新题')
    return
  }

  if (result.reason === 'invalid') {
    if (!captcha.inlineError.value) {
      message.error('图片选择有误，已换一组新题，请重试')
    }
    return
  }

  message.error('验证服务暂不可用，请稍后重试')
}

async function handleResetRateLimit(): Promise<void> {
  await captcha.resetRateLimit()
  message.info('已重置验证状态，请重新完成验证')
}

//校验表单并在需要时先通过人机验证，再调用认证 Store 完成登录
async function handleSubmit(): Promise<void> {
  if (auth.loading || captcha.sheetOpen.value) return
  submitError.value = ''

  try {
    await formRef.value?.validate()
  } catch {
    return
  }

  const email = normalizedEmail.value
  const needsChallenge = captchaGateService.isLoginChallengeRequired(email)
  let consumedTicket = false

  if (needsChallenge) {
    if (!captcha.hasValidTicket(email)) {
      await captcha.openFor(email)
      message.info('连续登录失败已达 2 次，请先完成人机验证')
      return
    }

    consumedTicket = captcha.consumeTicket(email)
    if (!consumedTicket) {
      await captcha.openFor(email)
      message.warning('验证凭证已失效，请重新完成人机验证')
      return
    }
  }

  try {
    await auth.login(form.email, form.password)
    captchaGateService.clearLoginFailures(email)
    captcha.invalidateTicket()
    message.success('登录成功')
    const target = resolveSafeRedirect(route.query.redirect)
    await router.replace(target)
  } catch (error: unknown) {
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
}
//用 router.replace 替换历史记录，避免登录后按浏览器后退回到登录页
</script>

<template>
  <UiPage class="auth-page">
    <div class="auth-shell">
      <UiCard class="auth-card" size="large">
        <header class="auth-header">
          <UiText level="meta" tag="p" class="auth-eyebrow">PHOTSTATT / PHASE 1</UiText>
          <UiTitle level="page" tag="h1" class="auth-title">登录账号</UiTitle>
          <UiText level="support" tag="p" class="auth-subtitle">
            使用本地账号登录，管理你的个人 Todo 计划。
          </UiText>
        </header>

        <UiAlert
          class="auth-notice"
          type="info"
          title="本地演示账号"
          description="当前版本不连接后端，账号与计划仅保存在本机浏览器本地存储中；连续输错 2 次密码后将触发图像验证，未通过验证前无法直接登录。"
        />

        <UiAlert
          v-if="hasLoginTicket"
          class="auth-verified"
          type="success"
          title="人机验证已通过"
          description="已获得一次性验证凭证，请确认密码后点击登录。"
        />

        <UiAlert
          v-if="submitError"
          class="auth-error"
          type="error"
          title="登录未通过"
          :description="submitError"
        />

        <UiForm
          ref="formRef"
          :model="form"
          :rules="rules"
          label-placement="top"
          :disabled="auth.loading"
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

          <div class="auth-actions">
            <UiButton type="primary" attr-type="submit" block :loading="auth.loading">
              登录
            </UiButton>
            <UiButton
              attr-type="button"
              secondary
              block
              :disabled="auth.loading"
              @click="fillDemoAccount"
            >
              填入演示账号
            </UiButton>
          </div>
        </UiForm>

        <footer class="auth-footer">
          <UiText level="support" tag="span">还没有本地账号？</UiText>
          <RouterLink class="auth-link ui-type-support" :to="registerLink"> 去注册 </RouterLink>
        </footer>
      </UiCard>
    </div>

    <ChallengeSheet
      :show="captcha.sheetOpen.value"
      eyebrow="LOGIN VERIFICATION"
      title="请完成人机验证"
      :busy="captcha.verifying.value"
      @cancel="captcha.closeSheet"
    >
      <ImageChallenge
        :prompt="captcha.challenge.value?.prompt ?? ''"
        :tiles="captcha.challenge.value?.tiles ?? []"
        :model-value="captcha.selectedTileIds.value"
        :status="challengeStatus"
        :error-message="captcha.loadError.value || captcha.inlineError.value"
        :lock-remaining-seconds="captcha.lockRemainingSeconds.value"
        :show-reset="true"
        :show-debug-auto-select="captcha.showDebugAutoSelect.value"
        submit-label="验证"
        @update:model-value="captcha.replaceSelection"
        @submit="handleVerifyChallenge"
        @refresh="captcha.refresh"
        @reset="handleResetRateLimit"
        @debug-auto-select="captcha.autoSelectDebugAnswer"
      />
    </ChallengeSheet>
  </UiPage>
</template>

<style scoped>
.auth-page {
  display: flex;
  flex: 1;
  flex-direction: column;
  max-width: none;
  margin: 0;
  padding: 0;
}

.auth-shell {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: var(--ui-space-6) var(--ui-space-4);
}

.auth-card {
  width: min(28rem, 100%);
}

.auth-header {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
}

.auth-eyebrow {
  margin: 0;
  color: var(--ui-color-accent);
}

.auth-title {
  margin: 0;
}

.auth-subtitle {
  margin: 0;
  color: var(--ui-color-muted);
}

.auth-notice {
  margin-top: var(--ui-space-5);
}

.auth-verified,
.auth-error {
  margin-top: var(--ui-space-4);
}

.auth-card :deep(.ui-form) {
  margin-top: var(--ui-space-5);
}

.auth-actions {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-3);
  margin-top: var(--ui-space-4);
}

.auth-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--ui-space-2);
  margin-top: var(--ui-space-5);
  padding-top: var(--ui-space-4);
  border-top: var(--ui-border-width) solid var(--ui-color-line);
}

.auth-link {
  color: var(--ui-color-accent);
  text-decoration: none;
}

.auth-link:hover {
  text-decoration: underline;
}

.auth-link:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

@media (max-width: 640px) {
  .auth-shell {
    min-height: auto;
    padding-top: var(--ui-space-4);
  }
}
</style>
