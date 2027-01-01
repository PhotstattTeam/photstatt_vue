//通用运行时守卫、本地存储访问与基础排序工具
//跨仓储、会话、主题与人机验证模块共用，消除重复拷贝。

import { normalizeEmail } from './account-rules'

//判断未知值是否为非数组普通对象
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

//生成带前缀的唯一标识（优先 randomUUID，旧环境回退时间戳加随机串）
export function createPrefixedId(prefix: string, separator = '-'): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}${separator}${globalThis.crypto.randomUUID()}`
  }
  return `${prefix}${separator}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

//将置顶项排在前面并保持组内原有相对顺序
export function sortPinnedFirst<T extends { pinned?: boolean }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
}

//安全获取浏览器 localStorage 实例（兼容隐私模式、禁用存储与无 window 环境）
export function resolveDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

//安全获取浏览器 sessionStorage 实例（兼容隐私模式、禁用存储与无 window 环境）
export function resolveSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

//按规范化邮箱拼接用户隔离存储键
export function buildScopedStorageKey(prefix: string, email: string): string {
  return `${prefix}${normalizeEmail(email)}`
}

//识别浏览器 localStorage 配额溢出异常（QuotaExceededError）
export function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { name?: unknown; code?: unknown }
  return (
    candidate.name === 'QuotaExceededError' ||
    candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    candidate.code === 22 ||
    candidate.code === 1014
  )
}
