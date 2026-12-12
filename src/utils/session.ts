//本地演示会话读写与角色补全工具
//二期接入后端令牌方案后删除本文件。

import {
  isSystemRole,
  PRESET_ADMIN_EMAIL,
  type Session,
  type SessionInput,
  type SystemRole,
} from '@/types/Account'

//定义本地会话存储键与字段约束常量
export const SESSION_STORAGE_KEY = 'photstatt.phase1.session.v1'

const MAX_EMAIL_LENGTH = 254
const MAX_DISPLAY_NAME_LENGTH = 50
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

//判断未知值是否为普通对象
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

//按码点计算字符串长度
function charLength(value: string): number {
  return [...value].length
}

//规范化邮箱为去空格小写格式
function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

//校验邮箱长度与基础格式
function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && BASIC_EMAIL_PATTERN.test(email)
}

//按存储值与内置规则解析系统角色
function resolveSessionRole(email: string, rawRole: unknown): SystemRole {
  if (isSystemRole(rawRole)) return rawRole
  return email === PRESET_ADMIN_EMAIL ? 'admin' : 'user'
}
//兼容旧版无 systemRole 的本地会话，防止升级后丢失角色

//安全获取浏览器本地存储对象
function resolveDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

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

  return {
    email,
    displayName,
    systemRole: resolveSessionRole(email, parsed.systemRole),
  }
}

//安全写入本地会话，受限时返回 false
export function writeSession(session: SessionInput, storageOverride?: Storage): boolean {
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

  const systemRole = resolveSessionRole(email, session.systemRole)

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
