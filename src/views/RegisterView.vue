<script setup lang="ts">
//本地账号注册页：表单校验通过后触发人机验证，验证通过自动消费一次性 ticket 完成注册并登录
//二期接后端时删掉本地演示说明文案并接入后端注册/验证接口

import { computed, reactive, ref, watch } from 'vue'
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
} from 'photstatt-ui'

import ChallengeSheet from '@/components/captcha/ChallengeSheet.vue'
import ImageChallenge, { type ImageChallengeStatus } from '@/components/captcha/ImageChallenge.vue'
import { useCaptchaChallenge } from '@/composables/use-captcha-challenge'
import { resolveSafeRedirect } from '@/router/redirect'
import { AuthError, useAuthStore } from '@/stores/auth'
import { isPasswordLengthValid } from '@/utils/password'

//注册字段长度上限与邮箱格式常量
const MAX_DISPLAY_NAME_LENGTH = 50
const MAX_EMAIL_LENGTH = 254
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

//初始化路由、认证 Store、消息、人机验证与表单状态
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const message = useMessage()
const captcha = useCaptchaChallenge({ purpose: 'register' })

const formRef = ref<FormInst | null>(null)
const submitError = ref('')

const form = reactive({
  displayName: '',
  email: '',
  password: '',
  confirmPassword: '',
})

const normalizedEmail = computed(() => form.email.trim().toLowerCase())

//邮箱变化时作废未使用的注册 ticket
watch(normalizedEmail, (next, prev) => {
  if (prev !== undefined && next !== prev) {
    captcha.invalidateTicket()
  }
})

//派生九宫格展示状态
const challengeStatus = computed<ImageChallengeStatus>(() => {
  if (captcha.isRateLimited.value) return 'rate-limited'
  if (captcha.loading.value) return 'loading'
  if (captcha.verifying.value) return 'verifying'
  if (captcha.loadError.value) return 'error'
  return 'ready'
})

//透传 redirect 参数到登录页链接
const loginLink = computed(() => {
  const redirect = route.query.redirect
  return typeof redirect === 'string' && redirect
    ? { path: '/login', query: { redirect } }
    : { path: '/login' }
})

//定义显示名、邮箱与密码字段校验规则
const rules: FormRules = {
  displayName: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const trimmed = typeof value === 'string' ? value.trim() : ''
        const length = [...trimmed].length
        if (length < 1) return new Error('请输入显示名')
        if (length > MAX_DISPLAY_NAME_LENGTH) {
          return new Error(`显示名不能超过 ${MAX_DISPLAY_NAME_LENGTH} 个字符`)
        }
        return true
      },
    },
  ],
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
  const consumed = captcha.consumeTicket(email)
  if (!consumed) {
    await captcha.openFor(email)
    message.warning('验证凭证已失效，请重新完成人机验证')
    return
  }

  try {
    await auth.register({
      displayName: form.displayName,
      email: form.email,
      password: form.password,
    })
    message.success('注册成功')
    const target = resolveSafeRedirect(route.query.redirect)
    await router.replace(target)
  } catch (error: unknown) {
    submitError.value = error instanceof AuthError ? error.message : '注册失败，请稍后重试'
  }
}

//处理九宫格核验：注册表单已合法，通过后自动消费 ticket 完成注册
async function handleVerifyChallenge(): Promise<void> {
  const result = await captcha.verify()

  if (result.ok) {
    await submitRegistration(normalizedEmail.value)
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

//校验表单并在弹出验证通过后完成注册与自动登录
async function handleSubmit(): Promise<void> {
  if (auth.loading || captcha.sheetOpen.value) return
  submitError.value = ''

  try {
    await formRef.value?.validate()
  } catch {
    return
  }

  const email = normalizedEmail.value
  if (!captcha.hasValidTicket(email)) {
    await captcha.openFor(email)
    return
  }

  await submitRegistration(email)
}
//AuthStore.register 内部已将用户输入规范化并写入会话，此处成功后直接跳转
</script>

<template>
  <UiPage class="auth-page">
    <div class="auth-shell">
      <UiCard class="auth-card" size="large">
        <header class="auth-header">
          <UiText level="meta" tag="p" class="auth-eyebrow">PHOTSTATT / PHASE 1</UiText>
          <UiTitle level="page" tag="h1" class="auth-title">创建本地账号</UiTitle>
          <UiText level="support" tag="p" class="auth-subtitle">
            注册后会自动登录，并为该邮箱开辟独立的个人 Todo 空间。
          </UiText>
        </header>

        <UiAlert
          class="auth-notice"
          type="warning"
          title="本地演示存储说明"
          description="这是本地演示账号，数据仅保存在当前浏览器，不会发起网络请求；清除站点数据会导致账号与计划丢失。"
        />

        <UiAlert
          v-if="submitError"
          class="auth-error"
          type="error"
          title="注册未通过"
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
              placeholder="请输入 8–72 字节密码"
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

          <div class="auth-actions">
            <UiButton type="primary" attr-type="submit" block :loading="auth.loading">
              注册并登录
            </UiButton>
          </div>
        </UiForm>

        <footer class="auth-footer">
          <UiText level="support" tag="span">已有本地账号？</UiText>
          <RouterLink class="auth-link ui-type-support" :to="loginLink"> 返回登录 </RouterLink>
        </footer>
      </UiCard>
    </div>

    <ChallengeSheet
      :show="captcha.sheetOpen.value"
      eyebrow="REGISTER VERIFICATION"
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
        submit-label="验证并注册"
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
