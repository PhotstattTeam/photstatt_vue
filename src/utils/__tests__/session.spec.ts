import { beforeEach, describe, expect, it } from 'vitest'

import { clearSession, readSession, SESSION_STORAGE_KEY, writeSession } from '../session'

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

describe('session utils', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('writes, reads, and clears a normalized session', () => {
    const saved = writeSession({
      email: '  Demo@Photstatt.Local ',
      displayName: '  演示用户  ',
    })

    expect(saved).toBe(true)
    expect(readSession()).toEqual({
      email: 'demo@photstatt.local',
      displayName: '演示用户',
    })

    clearSession()
    expect(readSession()).toBeNull()
  })

  it('returns null when stored session JSON is corrupted or invalid', () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, '{broken')
    expect(readSession()).toBeNull()

    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ email: 'not-an-email', displayName: 'Alice' }),
    )
    expect(readSession()).toBeNull()

    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ email: 'alice@example.com', displayName: '   ' }),
    )
    expect(readSession()).toBeNull()
  })

  it('rejects invalid session payloads on write', () => {
    expect(writeSession({ email: 'bad-email', displayName: 'Alice' })).toBe(false)
    expect(writeSession({ email: 'alice@example.com', displayName: '   ' })).toBe(false)
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull()
  })

  it('degrades safely without throwing when storage access fails', () => {
    const broken = createBrokenStorage()

    expect(writeSession({ email: 'alice@example.com', displayName: 'Alice' }, broken)).toBe(false)
    expect(readSession(broken)).toBeNull()
    expect(() => clearSession(broken)).not.toThrow()
  })
})
