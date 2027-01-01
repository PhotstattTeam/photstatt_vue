//人机验证门控服务：登录失败计数与限流锁持久化（localStorage）、客户端全局+邮箱双轨触发、一次性 ticket（绑定场景与邮箱）
//仅用于一期本地演示；二期接后端 /api/v1/auth/challenge* 后整层替换为服务端状态

import { normalizeEmail } from '@/utils/account-rules'
import { createPrefixedId, isPlainRecord, resolveDefaultStorage } from '@/utils/storage'
import type {
  ChallengePurpose,
  ChallengeSelection,
  ChallengeService,
  ChallengeVerificationResult,
} from './types'

export const CAPTCHA_GATE_STORAGE_KEY = 'photstatt.phase1.captcha.gate.v1'
export const LOGIN_CHALLENGE_THRESHOLD = 2
export const MAX_CONSECUTIVE_CHALLENGE_FAILURES = 3
export const RATE_LIMIT_LOCK_MS = 30_000
export const FAILURE_WINDOW_MS = 15 * 60_000
export const TICKET_TTL_MS = 5 * 60_000

interface FailureEntry {
  count: number
  lastFailureAt: number
}

interface ChallengeLockState {
  consecutiveFailures: number
  lockedUntil: number
  updatedAt: number
}

interface PersistedGateState {
  version: 1
  emailFailures: Record<string, FailureEntry>
  clientFailures: FailureEntry | null
  locks: Record<string, ChallengeLockState>
}

interface VerificationTicketRecord {
  purpose: ChallengePurpose
  email: string
  expiresAt: number
  used: boolean
}

export interface CaptchaGateOptions {
  challengeService: ChallengeService
  storage?: Storage | null
  now?: () => number
  loginThreshold?: number
  failureWindowMs?: number
  rateLimitLockMs?: number
  maxChallengeFailures?: number
  ticketTtlMs?: number
}

const MAX_FUTURE_CLOCK_SKEW_MS = 60_000

function scopeKey(purpose: ChallengePurpose, email: string): string {
  return `${purpose}:${normalizeEmail(email)}`
}

function createTicketId(): string {
  return createPrefixedId('pass', '_')
}

function createEmptyPersistedState(): PersistedGateState {
  return {
    version: 1,
    emailFailures: {},
    clientFailures: null,
    locks: {},
  }
}

function parseFailureEntry(value: unknown, now: number, windowMs: number): FailureEntry | null {
  if (!isPlainRecord(value)) return null
  const count = value.count
  const lastFailureAt = value.lastFailureAt
  if (
    typeof count !== 'number' ||
    !Number.isFinite(count) ||
    count <= 0 ||
    typeof lastFailureAt !== 'number' ||
    !Number.isFinite(lastFailureAt)
  ) {
    return null
  }
  if (lastFailureAt > now + MAX_FUTURE_CLOCK_SKEW_MS) return null
  if (now - lastFailureAt > windowMs) return null
  return { count: Math.floor(count), lastFailureAt }
}

function parseLockState(
  value: unknown,
  now: number,
  windowMs: number,
  maxLockMs: number,
): { state: ChallengeLockState | null; clamped: boolean } {
  if (!isPlainRecord(value)) return { state: null, clamped: false }
  const consecutiveFailures = value.consecutiveFailures
  const lockedUntil = value.lockedUntil
  const updatedAt = value.updatedAt

  if (
    typeof consecutiveFailures !== 'number' ||
    !Number.isFinite(consecutiveFailures) ||
    consecutiveFailures < 0 ||
    typeof lockedUntil !== 'number' ||
    !Number.isFinite(lockedUntil) ||
    typeof updatedAt !== 'number' ||
    !Number.isFinite(updatedAt)
  ) {
    return { state: null, clamped: true }
  }

  //钳制未来锁定上界与异常 updatedAt，并标记 clamped 以便回写存储终止无限循环锁定
  const maxAllowedLockUntil = now + maxLockMs
  const wasLockClamped = lockedUntil > maxAllowedLockUntil
  const wasUpdatedClamped = updatedAt > now + MAX_FUTURE_CLOCK_SKEW_MS
  const activeLock = lockedUntil > now ? Math.min(lockedUntil, maxAllowedLockUntil) : 0
  const activeFailures =
    !wasUpdatedClamped && now - updatedAt <= windowMs ? Math.floor(consecutiveFailures) : 0
  const clamped = wasLockClamped || wasUpdatedClamped
  if (activeLock === 0 && activeFailures === 0) {
    return { state: null, clamped }
  }

  return {
    state: {
      consecutiveFailures: activeFailures,
      lockedUntil: activeLock,
      updatedAt: wasUpdatedClamped ? now : updatedAt,
    },
    clamped,
  }
}

export class CaptchaGateService {
  private readonly challengeService: ChallengeService
  private readonly storageOverride?: Storage | null
  private readonly now: () => number
  private readonly loginThreshold: number
  private readonly failureWindowMs: number
  private readonly rateLimitLockMs: number
  private readonly maxChallengeFailures: number
  private readonly ticketTtlMs: number

  private memoryState: PersistedGateState = createEmptyPersistedState()
  private storageWriteFailed = false
  private readonly tickets = new Map<string, VerificationTicketRecord>()

  constructor(options: CaptchaGateOptions) {
    this.challengeService = options.challengeService
    this.storageOverride = options.storage
    this.now = options.now ?? (() => Date.now())
    this.loginThreshold = options.loginThreshold ?? LOGIN_CHALLENGE_THRESHOLD
    this.failureWindowMs = options.failureWindowMs ?? FAILURE_WINDOW_MS
    this.rateLimitLockMs = options.rateLimitLockMs ?? RATE_LIMIT_LOCK_MS
    this.maxChallengeFailures = options.maxChallengeFailures ?? MAX_CONSECUTIVE_CHALLENGE_FAILURES
    this.ticketTtlMs = options.ticketTtlMs ?? TICKET_TTL_MS
  }

  private getStorage(): Storage | null {
    if (this.storageOverride !== undefined) return this.storageOverride
    return resolveDefaultStorage()
  }

  private pruneStateWithMeta(raw: unknown): { state: PersistedGateState; dirty: boolean } {
    if (!isPlainRecord(raw) || raw.version !== 1) {
      return { state: createEmptyPersistedState(), dirty: false }
    }

    const currentNow = this.now()
    const next = createEmptyPersistedState()
    let dirty = false

    if (isPlainRecord(raw.emailFailures)) {
      for (const [email, entry] of Object.entries(raw.emailFailures)) {
        const normalized = normalizeEmail(email)
        if (!normalized) continue
        const parsed = parseFailureEntry(entry, currentNow, this.failureWindowMs)
        if (parsed) next.emailFailures[normalized] = parsed
      }
    }

    next.clientFailures = parseFailureEntry(raw.clientFailures, currentNow, this.failureWindowMs)

    if (isPlainRecord(raw.locks)) {
      for (const [key, entry] of Object.entries(raw.locks)) {
        const parsed = parseLockState(
          entry,
          currentNow,
          this.failureWindowMs,
          this.rateLimitLockMs,
        )
        if (parsed.clamped) dirty = true
        if (parsed.state) next.locks[key] = parsed.state
      }
    }

    return { state: next, dirty }
  }

  private pruneState(raw: unknown): PersistedGateState {
    return this.pruneStateWithMeta(raw).state
  }

  private readState(): PersistedGateState {
    const storage = this.getStorage()
    if (!storage || this.storageWriteFailed) {
      const { state, dirty } = this.pruneStateWithMeta(this.memoryState)
      if (dirty) {
        this.memoryState = state
      }
      return state
    }

    let raw: string | null
    try {
      raw = storage.getItem(CAPTCHA_GATE_STORAGE_KEY)
    } catch {
      return this.pruneState(this.memoryState)
    }

    if (!raw) return createEmptyPersistedState()

    try {
      const { state, dirty } = this.pruneStateWithMeta(JSON.parse(raw))
      //发现被钳制的远期锁或异常 updatedAt 时立即持久化写回，避免每次读取重新算出新的 30 秒锁
      if (dirty) {
        this.writeState(state)
      }
      return state
    } catch {
      try {
        storage.removeItem(CAPTCHA_GATE_STORAGE_KEY)
      } catch {
        //忽略清理损坏键异常
      }
      return createEmptyPersistedState()
    }
  }

  private writeState(state: PersistedGateState): void {
    const pruned = this.pruneState(state)
    this.memoryState = pruned

    const storage = this.getStorage()
    if (!storage) return

    const isEmpty =
      Object.keys(pruned.emailFailures).length === 0 &&
      pruned.clientFailures === null &&
      Object.keys(pruned.locks).length === 0

    try {
      if (isEmpty) {
        storage.removeItem(CAPTCHA_GATE_STORAGE_KEY)
        this.storageWriteFailed = false
        return
      }
      storage.setItem(CAPTCHA_GATE_STORAGE_KEY, JSON.stringify(pruned))
      this.storageWriteFailed = false
    } catch {
      //隐私模式或配额受限时切到内存态回退，避免后续 readState 读到旧值或空值丢失限流与失败次数
      this.storageWriteFailed = true
    }
  }

  getLoginFailureCount(email: string): number {
    const state = this.readState()
    const normalized = normalizeEmail(email)
    const emailCount = normalized ? (state.emailFailures[normalized]?.count ?? 0) : 0
    const clientCount = state.clientFailures?.count ?? 0
    return Math.max(emailCount, clientCount)
  }

  //邮箱维度或客户端全局维度任一达到阈值均需先完成人机验证，防止退出重开或切换邮箱绕过
  isLoginChallengeRequired(email: string): boolean {
    return this.getLoginFailureCount(email) >= this.loginThreshold
  }

  recordLoginFailure(email: string): number {
    const normalized = normalizeEmail(email)
    const currentNow = this.now()
    const state = this.readState()

    const prevClient = state.clientFailures?.count ?? 0
    state.clientFailures = {
      count: prevClient + 1,
      lastFailureAt: currentNow,
    }

    let nextEmailCount = state.clientFailures.count
    if (normalized) {
      const prevEmail = state.emailFailures[normalized]?.count ?? 0
      nextEmailCount = prevEmail + 1
      state.emailFailures[normalized] = {
        count: nextEmailCount,
        lastFailureAt: currentNow,
      }
    }

    this.writeState(state)
    return Math.max(nextEmailCount, state.clientFailures.count)
  }

  clearLoginFailures(email: string): void {
    const normalized = normalizeEmail(email)
    const state = this.readState()
    if (normalized) {
      delete state.emailFailures[normalized]
    }
    state.clientFailures = null
    this.writeState(state)
  }

  getRateLimitRemainingMs(purpose: ChallengePurpose, email: string): number {
    const state = this.readState()
    const key = scopeKey(purpose, email)
    const globalKey = `${purpose}:*`
    const currentNow = this.now()

    const scopedUntil = state.locks[key]?.lockedUntil ?? 0
    const globalUntil = state.locks[globalKey]?.lockedUntil ?? 0
    const lockedUntil = Math.max(scopedUntil, globalUntil)

    if (lockedUntil <= currentNow) return 0
    return lockedUntil - currentNow
  }

  resetRateLimit(purpose: ChallengePurpose, email: string): void {
    const state = this.readState()
    delete state.locks[scopeKey(purpose, email)]
    delete state.locks[`${purpose}:*`]
    this.writeState(state)
  }

  //核验九宫格选择：通过后立即消费题目并签发绑定 (purpose, email) 的一次性 ticket
  async verifyChallenge(
    selection: ChallengeSelection,
    context: { purpose: ChallengePurpose; email: string },
  ): Promise<ChallengeVerificationResult> {
    const remaining = this.getRateLimitRemainingMs(context.purpose, context.email)
    if (remaining > 0) {
      return {
        ok: false,
        reason: 'rate-limited',
        retryAfterMs: remaining,
      }
    }

    const result = await this.challengeService.verify(selection, context.purpose)
    const key = scopeKey(context.purpose, context.email)
    const globalKey = `${context.purpose}:*`
    const currentNow = this.now()

    if (!result.ok) {
      if (result.reason === 'invalid' || result.reason === 'rate-limited') {
        const state = this.readState()
        const prevFailures = Math.max(
          state.locks[key]?.consecutiveFailures ?? 0,
          state.locks[globalKey]?.consecutiveFailures ?? 0,
        )
        const nextFailures = prevFailures + 1

        if (result.reason === 'rate-limited' || nextFailures >= this.maxChallengeFailures) {
          const lockRecord: ChallengeLockState = {
            consecutiveFailures: 0,
            lockedUntil: currentNow + this.rateLimitLockMs,
            updatedAt: currentNow,
          }
          state.locks[key] = lockRecord
          state.locks[globalKey] = lockRecord
          this.writeState(state)
          return {
            ok: false,
            reason: 'rate-limited',
            retryAfterMs: this.rateLimitLockMs,
          }
        }

        const failureRecord: ChallengeLockState = {
          consecutiveFailures: nextFailures,
          lockedUntil: 0,
          updatedAt: currentNow,
        }
        state.locks[key] = failureRecord
        state.locks[globalKey] = failureRecord
        this.writeState(state)
      }

      return result
    }

    await this.challengeService.consume(selection.challengeId)
    const state = this.readState()
    delete state.locks[key]
    delete state.locks[globalKey]
    this.writeState(state)

    //签发新 ticket 前顺手清理已过期或已使用的历史 ticket，防止 Map 无界增长
    for (const [id, record] of this.tickets.entries()) {
      if (record.used || currentNow > record.expiresAt) {
        this.tickets.delete(id)
      }
    }

    const ticket = createTicketId()
    this.tickets.set(ticket, {
      purpose: context.purpose,
      email: normalizeEmail(context.email),
      expiresAt: currentNow + this.ticketTtlMs,
      used: false,
    })

    return {
      ok: true,
      ticket,
    }
  }

  //返回指定 ticket 当前剩余有效毫秒数（无效或已过期返回 0 并顺带清理）
  getTicketRemainingMs(
    ticket: string | null | undefined,
    purpose: ChallengePurpose,
    email: string,
  ): number {
    if (!ticket) return 0
    const record = this.tickets.get(ticket)
    if (!record || record.used) return 0
    const remaining = record.expiresAt - this.now()
    if (remaining <= 0) {
      this.tickets.delete(ticket)
      return 0
    }
    if (record.purpose !== purpose || record.email !== normalizeEmail(email)) {
      return 0
    }
    return remaining
  }

  //检查 ticket 当前是否有效（不消费，仅用于 UI 状态判断）
  hasValidTicket(
    ticket: string | null | undefined,
    purpose: ChallengePurpose,
    email: string,
  ): boolean {
    if (!ticket) return false
    const record = this.tickets.get(ticket)
    if (!record || record.used) return false
    if (this.now() > record.expiresAt) {
      this.tickets.delete(ticket)
      return false
    }
    return record.purpose === purpose && record.email === normalizeEmail(email)
  }

  //消费一次性 ticket：无论后续密码或注册是否成功，调用后该凭证立即作废
  consumeTicket(
    ticket: string | null | undefined,
    purpose: ChallengePurpose,
    email: string,
  ): boolean {
    if (!ticket) return false
    const record = this.tickets.get(ticket)
    if (!record || record.used) return false

    if (this.now() > record.expiresAt) {
      this.tickets.delete(ticket)
      return false
    }

    if (record.purpose !== purpose || record.email !== normalizeEmail(email)) {
      return false
    }

    record.used = true
    this.tickets.delete(ticket)
    return true
  }

  //主动撤销尚未使用的一次性 ticket（例如用户修改了邮箱）
  revokeTicket(ticket: string | null | undefined): void {
    if (!ticket) return
    this.tickets.delete(ticket)
  }

  resetAll(): void {
    this.memoryState = createEmptyPersistedState()
    this.storageWriteFailed = false
    this.tickets.clear()
    const storage = this.getStorage()
    try {
      storage?.removeItem(CAPTCHA_GATE_STORAGE_KEY)
    } catch {
      //忽略清理异常
    }
  }
}
