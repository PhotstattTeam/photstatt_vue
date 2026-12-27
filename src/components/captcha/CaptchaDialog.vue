<script setup lang="ts">
//人机验证通用弹窗封装：组合 ChallengeSheet 与 ImageChallenge，统一处理失败提示与重置限流
//验证通过后的业务动作由父页面通过 @verified 自行处理。

import { onBeforeUnmount } from 'vue'
import { useMessage } from 'photstatt-ui'

import {
  getCaptchaFailureNotice,
  type CaptchaChallengeController,
} from '@/composables/use-captcha-challenge'
import type { ChallengeVerificationResult } from '@/services/captcha'
import ChallengeSheet from './ChallengeSheet.vue'
import ImageChallenge from './ImageChallenge.vue'

const props = withDefaults(
  defineProps<{
    captcha: CaptchaChallengeController
    eyebrow: string
    title?: string
    submitLabel?: string
    showReset?: boolean
  }>(),
  {
    title: '请完成人机验证',
    submitLabel: '验证',
    showReset: true,
  },
)

const emit = defineEmits<{
  verified: [result: ChallengeVerificationResult]
}>()

const message = useMessage()
let isUnmounted = false

onBeforeUnmount(() => {
  isUnmounted = true
})

async function handleVerify(): Promise<void> {
  const result = await props.captcha.verify()
  if (isUnmounted) return
  if (result.ok) {
    emit('verified', result)
    return
  }

  const notice = getCaptchaFailureNotice(result, Boolean(props.captcha.inlineError.value))
  if (!notice) return

  if (notice.level === 'warning') {
    message.warning(notice.text)
  } else {
    message.error(notice.text)
  }
}

async function handleResetRateLimit(): Promise<void> {
  const resetOk = await props.captcha.resetRateLimit()
  if (isUnmounted || !resetOk) return
  message.info('已重置验证状态，请重新完成验证')
}
</script>

<template>
  <ChallengeSheet
    :show="captcha.sheetOpen.value"
    :eyebrow="eyebrow"
    :title="title"
    :busy="captcha.verifying.value"
    @cancel="captcha.closeSheet"
  >
    <ImageChallenge
      :prompt="captcha.challenge.value?.prompt ?? ''"
      :tiles="captcha.challenge.value?.tiles ?? []"
      :model-value="captcha.selectedTileIds.value"
      :status="captcha.status.value"
      :error-message="captcha.loadError.value || captcha.inlineError.value"
      :lock-remaining-seconds="captcha.lockRemainingSeconds.value"
      :show-reset="showReset"
      :show-debug-auto-select="captcha.showDebugAutoSelect.value"
      :submit-label="submitLabel"
      @update:model-value="captcha.replaceSelection"
      @submit="handleVerify"
      @refresh="captcha.refresh"
      @reset="handleResetRateLimit"
      @debug-auto-select="captcha.autoSelectDebugAnswer"
    />
  </ChallengeSheet>
</template>
