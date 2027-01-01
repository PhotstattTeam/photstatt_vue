//随时间推移与页面切回前台自动刷新当前时间戳的组合式函数
//供计划紧急度预警与数据统计页复用，后台暂停定时器、卸载时自动清理监听。

import { onBeforeUnmount, onMounted, ref } from 'vue'

const DEFAULT_CLOCK_INTERVAL_MS = 60_000
const MIN_CLOCK_INTERVAL_MS = 1_000
const FOCUS_DEDUPE_WINDOW_MS = 500

export function useLiveClock(intervalMs = DEFAULT_CLOCK_INTERVAL_MS) {
  const safeIntervalMs =
    typeof intervalMs === 'number' && Number.isFinite(intervalMs)
      ? Math.max(MIN_CLOCK_INTERVAL_MS, Math.floor(intervalMs))
      : DEFAULT_CLOCK_INTERVAL_MS
  const now = ref(Date.now())
  let timerId: number | null = null
  let lastResumeRefreshAt = 0
  let lastResumeMono = -Infinity

  function refreshNow(): void {
    now.value = Date.now()
  }

  function refreshOnResume(): void {
    const current = Date.now()
    const hasPerfNow =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
    if (hasPerfNow) {
      const mono = performance.now()
      if (mono - lastResumeMono < FOCUS_DEDUPE_WINDOW_MS) return
      lastResumeMono = mono
      lastResumeRefreshAt = current
      now.value = current
      return
    }
    if (current >= lastResumeRefreshAt && current - lastResumeRefreshAt < FOCUS_DEDUPE_WINDOW_MS) {
      return
    }
    lastResumeRefreshAt = current
    now.value = current
  }

  //默认 60 秒周期时自动对齐到下一整分触发，避免时钟最长延迟近 1 分钟
  function computeNextDelayMs(): number {
    if (safeIntervalMs === DEFAULT_CLOCK_INTERVAL_MS) {
      return Math.max(50, safeIntervalMs - (Date.now() % safeIntervalMs))
    }
    return safeIntervalMs
  }

  function scheduleNextTick(): void {
    if (typeof window === 'undefined') return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    timerId = window.setTimeout(() => {
      timerId = null
      refreshNow()
      scheduleNextTick()
    }, computeNextDelayMs())
  }

  function startTimer(): void {
    if (timerId !== null || typeof window === 'undefined') return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    scheduleNextTick()
  }

  function stopTimer(): void {
    if (timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerId)
      timerId = null
    }
  }

  function handleVisibilityChange(): void {
    if (typeof document === 'undefined') return
    if (document.visibilityState === 'hidden') {
      stopTimer()
      return
    }
    refreshOnResume()
    stopTimer()
    startTimer()
  }

  function handleWindowFocus(): void {
    refreshOnResume()
  }

  onMounted(() => {
    refreshNow()
    startTimer()
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleWindowFocus)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }
  })

  onBeforeUnmount(() => {
    stopTimer()
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleWindowFocus)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  })

  return {
    now,
    refreshNow,
  }
}
