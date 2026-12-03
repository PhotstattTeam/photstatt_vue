//页面级人机验证交互编排 Composable：串联题库发题、一次性 ticket、30 秒限流倒计时与 DEV 调试辅助

import { computed, onBeforeUnmount, ref } from 'vue'

import {
  CaptchaPoolError,
  captchaChallengeService,
  captchaGateService,
  type CaptchaChallenge,
  type CaptchaGateService,
  type ChallengePurpose,
  type ChallengeService,
  type ChallengeVerificationResult,
} from '@/services/captcha'

export interface UseCaptchaChallengeOptions {
  purpose: ChallengePurpose
  challengeService?: ChallengeService
  gateService?: CaptchaGateService
}

function isDevDebugEnabled(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('captchaDebug') === '1'
}

export function useCaptchaChallenge(options: UseCaptchaChallengeOptions) {
  const challengeService = options.challengeService ?? captchaChallengeService
  const gateService = options.gateService ?? captchaGateService
  const purpose = options.purpose

  const sheetOpen = ref(false)
  const activeEmail = ref('')
  const challenge = ref<CaptchaChallenge | null>(null)
  const selectedTileIds = ref<string[]>([])
  const loading = ref(false)
  const verifying = ref(false)
  const loadError = ref('')
  const inlineError = ref('')
  const verificationTicket = ref<string | null>(null)
  const lockRemainingSeconds = ref(0)

  let loadSeq = 0
  let countdownTimer: number | undefined

  const isRateLimited = computed(() => lockRemainingSeconds.value > 0)
  const selectedCount = computed(() => selectedTileIds.value.length)
  const showDebugAutoSelect = computed(
    () =>
      isDevDebugEnabled() &&
      typeof challengeService.getDebugAnswer === 'function' &&
      challenge.value !== null &&
      !isRateLimited.value,
  )

  function stopCountdown(): void {
    if (countdownTimer !== undefined) {
      window.clearInterval(countdownTimer)
      countdownTimer = undefined
    }
  }

  function syncCountdown(email: string): number {
    const remainingMs = gateService.getRateLimitRemainingMs(purpose, email)
    const seconds = remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0
    lockRemainingSeconds.value = seconds

    if (seconds <= 0) {
      stopCountdown()
      return 0
    }

    if (countdownTimer === undefined && typeof window !== 'undefined') {
      countdownTimer = window.setInterval(() => {
        const nextMs = gateService.getRateLimitRemainingMs(purpose, activeEmail.value)
        const nextSeconds = nextMs > 0 ? Math.ceil(nextMs / 1000) : 0
        lockRemainingSeconds.value = nextSeconds

        if (nextSeconds <= 0) {
          stopCountdown()
          if (sheetOpen.value && !loading.value) {
            void loadChallenge()
          }
        }
      }, 250)
    }

    return seconds
  }

  async function loadChallenge(): Promise<void> {
    const currentSeq = ++loadSeq
    loading.value = true
    loadError.value = ''
    inlineError.value = ''

    try {
      const next = await challengeService.createChallenge(purpose)
      if (currentSeq !== loadSeq) return
      challenge.value = next
      selectedTileIds.value = []
    } catch (error: unknown) {
      if (currentSeq !== loadSeq) return
      challenge.value = null
      selectedTileIds.value = []
      loadError.value =
        error instanceof CaptchaPoolError ? error.message : '验证题目加载失败，请稍后重试'
    } finally {
      if (currentSeq === loadSeq) {
        loading.value = false
      }
    }
  }

  async function openFor(email: string): Promise<void> {
    activeEmail.value = email.trim().toLowerCase()
    sheetOpen.value = true
    inlineError.value = ''

    const lockedSeconds = syncCountdown(activeEmail.value)
    if (lockedSeconds > 0) return

    await loadChallenge()
  }

  function closeSheet(): void {
    if (verifying.value) return
    sheetOpen.value = false
  }

  function clearChallenge(): void {
    loadSeq += 1
    challenge.value = null
    selectedTileIds.value = []
    loading.value = false
    loadError.value = ''
    inlineError.value = ''
  }

  function replaceSelection(tileIds: string[]): void {
    if (!challenge.value) return
    const allowed = new Set(challenge.value.tiles.map((tile) => tile.id))
    selectedTileIds.value = [...new Set(tileIds)].filter((id) => allowed.has(id))
    if (selectedTileIds.value.length > 0) {
      inlineError.value = ''
    }
  }

  async function refresh(): Promise<void> {
    if (verifying.value || loading.value || isRateLimited.value) return
    await loadChallenge()
  }

  async function verify(): Promise<ChallengeVerificationResult> {
    if (verifying.value || loading.value) {
      return { ok: false, reason: 'unavailable' }
    }

    const lockedSeconds = syncCountdown(activeEmail.value)
    if (lockedSeconds > 0) {
      return { ok: false, reason: 'rate-limited', retryAfterMs: lockedSeconds * 1000 }
    }

    if (!challenge.value) {
      inlineError.value = '请先等待验证题目加载完成'
      return { ok: false, reason: 'unavailable' }
    }

    if (selectedTileIds.value.length === 0) {
      inlineError.value = '请至少选择一张符合条件的图片'
      return { ok: false, reason: 'invalid' }
    }

    verifying.value = true
    inlineError.value = ''

    try {
      const result = await gateService.verifyChallenge(
        {
          challengeId: challenge.value.id,
          selectedTileIds: [...selectedTileIds.value],
        },
        {
          purpose,
          email: activeEmail.value,
        },
      )

      if (result.ok && result.ticket) {
        verificationTicket.value = result.ticket
        sheetOpen.value = false
        stopCountdown()
        lockRemainingSeconds.value = 0
        clearChallenge()
        return result
      }

      if (result.reason === 'rate-limited') {
        syncCountdown(activeEmail.value)
        clearChallenge()
        return result
      }

      await loadChallenge()
      return result
    } catch {
      return { ok: false, reason: 'unavailable' }
    } finally {
      verifying.value = false
    }
  }

  async function resetRateLimit(): Promise<void> {
    gateService.resetRateLimit(purpose, activeEmail.value)
    stopCountdown()
    lockRemainingSeconds.value = 0
    await loadChallenge()
  }

  function autoSelectDebugAnswer(): boolean {
    if (!showDebugAutoSelect.value || !challenge.value || !challengeService.getDebugAnswer) {
      return false
    }
    const answerIds = challengeService.getDebugAnswer(challenge.value.id)
    replaceSelection(answerIds)
    return answerIds.length > 0
  }

  function hasValidTicket(email: string): boolean {
    return gateService.hasValidTicket(verificationTicket.value, purpose, email)
  }

  function consumeTicket(email: string): boolean {
    const ticket = verificationTicket.value
    verificationTicket.value = null
    return gateService.consumeTicket(ticket, purpose, email)
  }

  function invalidateTicket(): void {
    gateService.revokeTicket(verificationTicket.value)
    verificationTicket.value = null
  }

  onBeforeUnmount(() => {
    stopCountdown()
  })

  return {
    sheetOpen,
    activeEmail,
    challenge,
    selectedTileIds,
    selectedCount,
    loading,
    verifying,
    loadError,
    inlineError,
    verificationTicket,
    lockRemainingSeconds,
    isRateLimited,
    showDebugAutoSelect,
    openFor,
    closeSheet,
    loadChallenge,
    clearChallenge,
    replaceSelection,
    refresh,
    verify,
    resetRateLimit,
    autoSelectDebugAnswer,
    hasValidTicket,
    consumeTicket,
    invalidateTicket,
  }
}
