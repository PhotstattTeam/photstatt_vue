import type { Session } from '@/types/Account'

// 一期本地演示会话工具：仅保存邮箱与显示名，二期接入 JWT / refresh token 后删除。
export const SESSION_STORAGE_KEY = 'photstatt.phase1.session.v1'

const MAX_EMAIL_LENGTH = 254
const MAX_DISPLAY_NAME_LENGTH = 50
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function charLength(value: string): number {
  return [...value].length
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && BASIC_EMAIL_PATTERN.test(email)
}

function resolveDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * 安全读取本地会话；JSON 损坏、字段缺失或存储不可用时返回 null。
 */
export function readSession(storageOverride?: Storage): Session | null {
  const storage = storageOverride ?? resolveDefaultStorage()
  if (!storage) return null

  let raw: string | null
  try {
    raw = storage.getItem(SESSION_STORAGE_KEY)
  } catch {
    return null
  }
  if (!raw) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }

  if (!isRecord(parsed)) return null

  const email = typeof parsed.email === 'string' ? normalizeEmail(parsed.email) : ''
  const displayName = typeof parsed.displayName === 'string' ? parsed.displayName.trim() : ''

  if (
    !isValidEmail(email) ||
    charLength(displayName) < 1 ||
    charLength(displayName) > MAX_DISPLAY_NAME_LENGTH
  ) {
    return null
  }

  return { email, displayName }
}

/**
 * 安全写入本地会话；隐私模式或存储受限时返回 false 而不抛异常导致页面崩溃。
 */
export function writeSession(session: Session, storageOverride?: Storage): boolean {
  const email = normalizeEmail(session.email)
  const displayName = session.displayName.trim()

  if (
    !isValidEmail(email) ||
    charLength(displayName) < 1 ||
    charLength(displayName) > MAX_DISPLAY_NAME_LENGTH
  ) {
    return false
  }

  const storage = storageOverride ?? resolveDefaultStorage()
  if (!storage) return false

  try {
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ email, displayName }))
    return true
  } catch {
    return false
  }
}

/**
 * 安全清除本地会话。
 */
export function clearSession(storageOverride?: Storage): void {
  const storage = storageOverride ?? resolveDefaultStorage()
  if (!storage) return

  try {
    storage.removeItem(SESSION_STORAGE_KEY)
  } catch {
    // 忽略只读存储或隐私模式清理失败
  }
}
