//本地演示会话读写与角色补全工具
//二期接入后端令牌方案后删除本文件。

import { resolveSystemRole, type Session, type SessionInput } from '@/types/Account'
import {
  countCodePoints,
  isValidEmail,
  MAX_DISPLAY_NAME_LENGTH,
  normalizeEmail,
} from '@/utils/account-rules'
import { isPlainRecord, resolveDefaultStorage } from '@/utils/storage'

//定义本地会话存储键常量
export const SESSION_STORAGE_KEY = 'photstatt.phase1.session.v1'

//安全读取本地会话，异常或损坏返回 null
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

  if (!isPlainRecord(parsed)) return null

  const email = typeof parsed.email === 'string' ? normalizeEmail(parsed.email) : ''
  const displayName = typeof parsed.displayName === 'string' ? parsed.displayName.trim() : ''

  if (
    !isValidEmail(email) ||
    countCodePoints(displayName) < 1 ||
    countCodePoints(displayName) > MAX_DISPLAY_NAME_LENGTH
  ) {
    return null
  }

  return {
    email,
    displayName,
    systemRole: resolveSystemRole(email, parsed.systemRole),
  }
}

//安全写入本地会话，受限时返回 false
export function writeSession(session: SessionInput, storageOverride?: Storage): boolean {
  const email = normalizeEmail(session.email)
  const displayName = session.displayName.trim()

  if (
    !isValidEmail(email) ||
    countCodePoints(displayName) < 1 ||
    countCodePoints(displayName) > MAX_DISPLAY_NAME_LENGTH
  ) {
    return false
  }

  const storage = storageOverride ?? resolveDefaultStorage()
  if (!storage) return false

  const systemRole = resolveSystemRole(email, session.systemRole)

  try {
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ email, displayName, systemRole }))
    return true
  } catch {
    return false
  }
}

//安全清除本地会话记录
export function clearSession(storageOverride?: Storage): void {
  const storage = storageOverride ?? resolveDefaultStorage()
  if (!storage) return

  try {
    storage.removeItem(SESSION_STORAGE_KEY)
  } catch {
    //忽略只读存储或隐私模式清理失败
  }
}
