//本地主题偏好读写、规范化与生效主题解析
//二期如需同步云端偏好，直接替换此层存储即可

import type { ConfigProviderTheme, ResolvedConfigProviderTheme } from 'photstatt-ui'

//主题模式常量、默认值与中文标签
export const THEME_MODES = ['light', 'dark', 'system'] as const

export type ThemeMode = ConfigProviderTheme
export type ResolvedTheme = ResolvedConfigProviderTheme

export const DEFAULT_THEME_MODE: ThemeMode = 'system'
export const THEME_STORAGE_KEY = 'photstatt.phase1.theme.v1'

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  light: '浅色',
  dark: '深色',
  system: '系统',
}

//判断未知值是否为合法主题模式
export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

//将用户输入规范化，非法值降级默认模式
export function normalizeThemeMode(value: unknown): ThemeMode {
  if (typeof value !== 'string') return DEFAULT_THEME_MODE
  const normalized = value.trim().toLowerCase()
  return isThemeMode(normalized) ? normalized : DEFAULT_THEME_MODE
}

//安全获取浏览器本地存储实例
function resolveDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}
//兼容隐私模式、禁用存储或无 window 的测试环境

//安全读取主题偏好，异常或非法值均降级
export function readThemeMode(storageOverride?: Storage): ThemeMode {
  const storage = storageOverride ?? resolveDefaultStorage()
  if (!storage) return DEFAULT_THEME_MODE

  try {
    const raw = storage.getItem(THEME_STORAGE_KEY)
    return raw ? normalizeThemeMode(raw) : DEFAULT_THEME_MODE
  } catch {
    return DEFAULT_THEME_MODE
  }
}

//安全写入主题偏好，失败时返回 false
export function writeThemeMode(mode: ThemeMode, storageOverride?: Storage): boolean {
  if (!isThemeMode(mode)) return false

  const storage = storageOverride ?? resolveDefaultStorage()
  if (!storage) return false

  try {
    storage.setItem(THEME_STORAGE_KEY, mode)
    return true
  } catch {
    return false
  }
}

//检测当前系统是否偏好深色外观
export function prefersDarkScheme(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches === true
    )
  } catch {
    return false
  }
}
//使用可选链兼容 jsdom 等无 matchMedia 的运行环境

//将三态偏好解析为实际生效明暗主题
export function resolveThemeMode(mode: ThemeMode, prefersDark?: boolean): ResolvedTheme {
  if (mode === 'system') {
    const isDark = prefersDark ?? prefersDarkScheme()
    return isDark ? 'dark' : 'light'
  }
  return mode
}

//挂载前同步根文档主题属性，避免闪白
export function applyDocumentTheme(
  mode: ThemeMode,
  targetDocument?: Document,
  prefersDark?: boolean,
): ResolvedTheme {
  const resolved = resolveThemeMode(mode, prefersDark)
  const doc = targetDocument ?? (typeof document !== 'undefined' ? document : null)

  if (doc?.documentElement) {
    doc.documentElement.setAttribute('data-ui-theme', resolved)
    doc.documentElement.style.colorScheme = resolved
  }

  return resolved
}
//与 UiConfigProvider 写入的 data-ui-theme 和 colorScheme 保持同源
