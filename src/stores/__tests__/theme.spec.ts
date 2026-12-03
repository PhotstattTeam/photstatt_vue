//主题状态 Store 默认态、切换与持久化单测

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { THEME_STORAGE_KEY } from '@/utils/theme'
import { createThemeStore } from '../theme'

//构造只读失败 Storage 桩对象
function createReadOnlyStorage(): Storage {
  return {
    length: 0,
    clear() {},
    getItem() {
      return 'light'
    },
    key() {
      return null
    },
    removeItem() {
      throw new Error('QuotaExceededError')
    },
    setItem() {
      throw new Error('QuotaExceededError')
    },
  }
}

//验证 Store 默认值、恢复、非法降级与切换
describe('theme store', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setActivePinia(createPinia())
  })

  it('starts in system mode by default and persists updates', () => {
    const useStore = createThemeStore('theme-default')
    const store = useStore()

    expect(store.mode).toBe('system')

    expect(store.setTheme('dark')).toBe(true)
    expect(store.mode).toBe('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    expect(store.setTheme('light')).toBe(true)
    expect(store.mode).toBe('light')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })

  it('restores valid persisted mode and degrades invalid stored mode to system', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    const useValidStore = createThemeStore('theme-valid')
    expect(useValidStore().mode).toBe('dark')

    window.localStorage.setItem(THEME_STORAGE_KEY, 'invalid-mode')
    const useInvalidStore = createThemeStore('theme-invalid')
    expect(useInvalidStore().mode).toBe('system')
  })

  it('keeps in-memory mode update even when storage write fails', () => {
    const useReadOnlyStore = createThemeStore('theme-readonly', {
      storage: createReadOnlyStorage(),
    })
    const store = useReadOnlyStore()

    expect(store.mode).toBe('light')
    expect(store.setTheme('dark')).toBe(false)
    expect(store.mode).toBe('dark')
  })
})
