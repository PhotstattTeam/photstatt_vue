//主题偏好工具读写、降级与解析单元测试

import { beforeEach, describe, expect, it } from 'vitest'

import {
  applyDocumentTheme,
  DEFAULT_THEME_MODE,
  isThemeMode,
  normalizeThemeMode,
  readThemeMode,
  resolveThemeMode,
  THEME_STORAGE_KEY,
  writeThemeMode,
} from '../theme'

//构造读写均抛异常的故障 Storage 桩对象
function createBrokenStorage(): Storage {
  return {
    length: 0,
    clear() {},
    getItem() {
      throw new Error('SecurityError')
    },
    key() {
      return null
    },
    removeItem() {
      throw new Error('SecurityError')
    },
    setItem() {
      throw new Error('QuotaExceededError')
    },
  }
}

//验证默认态、规范化、持久化与异常降级
describe('theme utils', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.removeAttribute('data-ui-theme')
    document.documentElement.style.colorScheme = ''
  })

  it('defaults to system when storage is empty', () => {
    expect(DEFAULT_THEME_MODE).toBe('system')
    expect(readThemeMode()).toBe('system')
  })

  it('persists and reads light, dark, and system modes', () => {
    for (const mode of ['light', 'dark', 'system'] as const) {
      expect(writeThemeMode(mode)).toBe(true)
      expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe(mode)
      expect(readThemeMode()).toBe(mode)
    }
  })

  it('normalizes valid strings and falls back to system for invalid values', () => {
    expect(isThemeMode('dark')).toBe(true)
    expect(isThemeMode('auto')).toBe(false)

    expect(normalizeThemeMode('  DARK  ')).toBe('dark')
    expect(normalizeThemeMode('Light')).toBe('light')
    expect(normalizeThemeMode('unknown')).toBe('system')
    expect(normalizeThemeMode(null)).toBe('system')

    window.localStorage.setItem(THEME_STORAGE_KEY, 'corrupted-value')
    expect(readThemeMode()).toBe('system')
  })

  it('degrades safely when storage access throws', () => {
    const broken = createBrokenStorage()

    expect(writeThemeMode('dark', broken)).toBe(false)
    expect(readThemeMode(broken)).toBe('system')
  })

  it('resolves explicit and system themes and applies them to documentElement', () => {
    expect(resolveThemeMode('light', true)).toBe('light')
    expect(resolveThemeMode('dark', false)).toBe('dark')
    expect(resolveThemeMode('system', true)).toBe('dark')
    expect(resolveThemeMode('system', false)).toBe('light')

    const applied = applyDocumentTheme('system', document, true)
    expect(applied).toBe('dark')
    expect(document.documentElement.getAttribute('data-ui-theme')).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })
})
