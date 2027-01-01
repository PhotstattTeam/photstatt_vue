//页面级人机验证交互编排 Composable：串联题库发题、一次性 ticket、30 秒限流倒计时与 DEV 调试辅助
//二期切后端发题与判题接口时无需修改页面与弹窗调用方式。

import { computed, onBeforeUnmount, ref, watch } from 'vue'

import type { ImageChallengeStatus } from '@/components/captcha/ImageChallenge.vue'
import {
  CAPTCHA_GATE_STORAGE_KEY,
  CaptchaPoolError,
  TICKET_TTL_MS,
  captchaChallengeService,
  captchaGateService,
  type CaptchaChallenge,
  type CaptchaGateService,
  type ChallengePurpose,
  type ChallengeService,
  type ChallengeVerificationResult,
} from '@/services/captcha'
import { normalizeEmail } from '@/utils/account-rules'

export interface UseCaptchaChallengeOptions {
  purpose: ChallengePurpose
  email?: () => string
  challengeService?: ChallengeService
  gateService?: CaptchaGateService
}

export interface CaptchaFailureNotice {
  level: 'error' | 'warning'
  text: string
}

//将验证失败结果映射为用户提示文案；已有行内错误提示的 invalid 或主动取消场景返回 null 避免重复/误报弹窗
export function getCaptchaFailureNotice(
  result: ChallengeVerificationResult,
  hasInlineError: boolean,
): CaptchaFailureNotice | null {
  if (result.ok || result.reason === 'cancelled') return null
  if (result.reason === 'rate-limited') {
    return { level: 'error', text: '连续选错次数过多，已暂时锁定，请稍后再试' }
  }
  if (result.reason === 'expired') {
    return { level: 'warning', text: '验证题目已过期，已为你换一组新题' }
  }
  if (result.reason === 'invalid') {
    return hasInlineError ? null : { level: 'error', text: '图片选择有误，已换一组新题，请重试' }
  }
  return { level: 'error', text: '验证服务暂不可用，请稍后重试' }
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
  let verifySeq = 0
  let countdownTimer: number | undefined
  let ticketExpiryTimer: number | undefined
  let lockedUntilMs = 0
  let isUnmounted = false

  const isRateLimited = computed(() => lockRemainingSeconds.value > 0)
  const selectedCount = computed(() => selectedTileIds.value.length)
  const status = computed<ImageChallengeStatus>(() => {
    if (isRateLimited.value) return 'rate-limited'
    if (loading.value) return 'loading'
    if (verifying.value) return 'verifying'
    if (loadError.value) return 'error'
    return 'ready'
  })
  const showDebugAutoSelect = computed(
    () =>
      isDevDebugEnabled() &&
      typeof challengeService.getDebugAnswer === 'function' &&
      challenge.value !== null &&
      !isRateLimited.value,
  )

  function clearTicketExpiryTimer(): void {
    if (ticketExpiryTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(ticketExpiryTimer)
      ticketExpiryTimer = undefined
    }
  }

  function scheduleTicketExpiry(): void {
    clearTicketExpiryTimer()
    if (isUnmounted || typeof window === 'undefined' || !verificationTicket.value) return
    const remainingMs =
      typeof gateService.getTicketRemainingMs === 'function'
        ? gateService.getTicketRemainingMs(
            verificationTicket.value,
            purpose,
            activeEmail.value,
          )
        : TICKET_TTL_MS
    if (remainingMs <= 0) {
      verificationTicket.value = null
      return
    }
    ticketExpiryTimer = window.setTimeout(() => {
      ticketExpiryTimer = undefined
      if (isUnmounted) return
      if (
        verificationTicket.value &&
        !gateService.hasValidTicket(verificationTicket.value, purpose, activeEmail.value)
      ) {
        verificationTicket.value = null
      }
    }, remainingMs + 50)
  }

  function discardChallenge(target: CaptchaChallenge | null): void {
    if (!target) return
    void Promise.resolve()
      .then(() => challengeService.consume(target.id))
      .catch(() => {})
  }

  function stopCountdown(): void {
    if (countdownTimer !== undefined && typeof window !== 'undefined') {
      window.clearInterval(countdownTimer)
      countdownTimer = undefined
    }
  }

  function tickCountdownFromMemory(): void {
    if (isUnmounted) {
      stopCountdown()
      return
    }
    const remainingMs = Math.max(0, lockedUntilMs - Date.now())
    const nextSeconds = remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0
    lockRemainingSeconds.value = nextSeconds

    if (nextSeconds <= 0) {
      lockedUntilMs = 0
      stopCountdown()
      if (sheetOpen.value && !loading.value) {
        void loadChallenge()
      }
    }
  }

  function startCountdownInterval(): void {
    if (isUnmounted || countdownTimer !== undefined || typeof window === 'undefined') return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    countdownTimer = window.setInterval(tickCountdownFromMemory, 500)
  }

  function syncCountdown(email: string): number {
    const remainingMs = gateService.getRateLimitRemainingMs(purpose, email)
    const seconds = remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0
    lockRemainingSeconds.value = seconds

    if (seconds <= 0) {
      lockedUntilMs = 0
      stopCountdown()
      return 0
    }

    lockedUntilMs = Date.now() + remainingMs
    startCountdownInterval()
    return seconds
  }

  function handleVisibilityChange(): void {
    if (isUnmounted || typeof document === 'undefined') return
    if (document.visibilityState === 'hidden') {
      stopCountdown()
      return
    }
    if (
      verificationTicket.value &&
      !gateService.hasValidTicket(verificationTicket.value, purpose, activeEmail.value)
    ) {
      clearTicketExpiryTimer()
      verificationTicket.value = null
    }
    if (sheetOpen.value && activeEmail.value) {
      const prevRateLimited = isRateLimited.value
      const nextSeconds = syncCountdown(activeEmail.value)
      if (nextSeconds <= 0 && !loading.value && (prevRateLimited || !challenge.value)) {
        void loadChallenge()
      }
    }
  }

  function handleStorageSync(event: StorageEvent): void {
    if (isUnmounted) return
    if (event.storageArea && event.storageArea !== window.localStorage) return
    if (event.key !== null && event.key !== CAPTCHA_GATE_STORAGE_KEY) return
    if (!sheetOpen.value || !activeEmail.value) return
    const prevRateLimited = isRateLimited.value
    const nextSeconds = syncCountdown(activeEmail.value)
    if (nextSeconds > 0) {
      clearChallenge()
      return
    }
    if (prevRateLimited && !loading.value) {
      void loadChallenge()
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorageSync)
  }

  async function loadChallenge(): Promise<void> {
    if (isUnmounted) return
    const previousChallenge = challenge.value
    const currentSeq = ++loadSeq
    loading.value = true
    loadError.value = ''
    inlineError.value = ''

    try {
      const next = await challengeService.createChallenge(purpose)
      if (isUnmounted || currentSeq !== loadSeq) {
        discardChallenge(next)
        return
      }
      if (previousChallenge && previousChallenge.id !== next.id) {
        discardChallenge(previousChallenge)
      }
      challenge.value = next
      selectedTileIds.value = []
    } catch (error: unknown) {
      if (isUnmounted || currentSeq !== loadSeq) return
      if (previousChallenge) {
        discardChallenge(previousChallenge)
      }
      challenge.value = null
      selectedTileIds.value = []
      loadError.value =
        error instanceof CaptchaPoolError ? error.message : '验证题目加载失败，请稍后重试'
    } finally {
      if (!isUnmounted && currentSeq === loadSeq) {
        loading.value = false
      }
    }
  }

  async function openFor(email: string): Promise<void> {
    if (isUnmounted) return
    verifySeq += 1
    verifying.value = false
    activeEmail.value = normalizeEmail(email)
    sheetOpen.value = true
    inlineError.value = ''

    const lockedSeconds = syncCountdown(activeEmail.value)
    if (lockedSeconds > 0) {
      clearChallenge()
      return
    }

    await loadChallenge()
  }

  function closeSheet(): void {
    if (verifying.value) return
    verifySeq += 1
    sheetOpen.value = false
    stopCountdown()
    clearChallenge()
  }

  function clearChallenge(): void {
    loadSeq += 1
    const prev = challenge.value
    challenge.value = null
    discardChallenge(prev)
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
    if (isUnmounted) {
      return { ok: false, reason: 'cancelled' }
    }
    if (verifying.value || loading.value) {
      return { ok: false, reason: 'unavailable' }
    }

    const remainingMs = gateService.getRateLimitRemainingMs(purpose, activeEmail.value)
    if (remainingMs > 0) {
      syncCountdown(activeEmail.value)
      clearChallenge()
      return { ok: false, reason: 'rate-limited', retryAfterMs: remainingMs }
    }

    if (!challenge.value) {
      inlineError.value = '请先等待验证题目加载完成'
      return { ok: false, reason: 'unavailable' }
    }

    if (selectedTileIds.value.length === 0) {
      inlineError.value = '请至少选择一张符合条件的图片'
      return { ok: false, reason: 'invalid' }
    }

    const currentVerifySeq = ++verifySeq
    verifying.value = true
    inlineError.value = ''

    let result: ChallengeVerificationResult
    try {
      result = await gateService.verifyChallenge(
        {
          challengeId: challenge.value.id,
          selectedTileIds: [...selectedTileIds.value],
        },
        {
          purpose,
          email: activeEmail.value,
        },
      )
    } catch {
      if (isUnmounted || currentVerifySeq !== verifySeq || !sheetOpen.value) {
        return { ok: false, reason: 'cancelled' }
      }
      return { ok: false, reason: 'unavailable' }
    } finally {
      if (currentVerifySeq === verifySeq) {
        verifying.value = false
      }
    }

    if (currentVerifySeq !== verifySeq || !sheetOpen.value) {
      if (result.ok && result.ticket) {
        gateService.revokeTicket(result.ticket)
      }
      return { ok: false, reason: 'cancelled' }
    }

    if (result.ok && result.ticket) {
      if (verificationTicket.value) {
        gateService.revokeTicket(verificationTicket.value)
      }
      verificationTicket.value = result.ticket
      scheduleTicketExpiry()
      sheetOpen.value = false
      lockedUntilMs = 0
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
    if (currentVerifySeq !== verifySeq || !sheetOpen.value) {
      return { ok: false, reason: 'cancelled' }
    }
    if (loadError.value) {
      return { ok: false, reason: 'unavailable' }
    }
    return result
  }

  async function resetRateLimit(): Promise<boolean> {
    if (isUnmounted || verifying.value || loading.value) return false
    gateService.resetRateLimit(purpose, activeEmail.value)
    lockedUntilMs = 0
    stopCountdown()
    lockRemainingSeconds.value = 0
    await loadChallenge()
    return sheetOpen.value && !loadError.value && challenge.value !== null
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
    const valid = gateService.hasValidTicket(verificationTicket.value, purpose, email)
    if (!valid && verificationTicket.value && normalizeEmail(email) === activeEmail.value) {
      clearTicketExpiryTimer()
      verificationTicket.value = null
    }
    return valid
  }

  function consumeTicket(email: string): boolean {
    clearTicketExpiryTimer()
    const ticket = verificationTicket.value
    verificationTicket.value = null
    return gateService.consumeTicket(ticket, purpose, email)
  }

  function invalidateTicket(): void {
    clearTicketExpiryTimer()
    gateService.revokeTicket(verificationTicket.value)
    verificationTicket.value = null
  }

  if (options.email) {
    watch(
      () => normalizeEmail(options.email!()),
      (next, prev) => {
        if (prev !== undefined && next !== prev) {
          invalidateTicket()
        }
      },
    )
  }

  onBeforeUnmount(() => {
    isUnmounted = true
    verifySeq += 1
    loadSeq += 1
    stopCountdown()
    clearTicketExpiryTimer()
    clearChallenge()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorageSync)
    }
    invalidateTicket()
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
    status,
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

export type CaptchaChallengeController = ReturnType<typeof useCaptchaChallenge>
