//测试文件，ai生成，后期需要优化
//令令令申申申申申，快速哈希不是生产级哈希，第二期一定要删，一定要删
import { describe, expect, it } from 'vitest'

import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_BYTES,
  createPasswordSalt,
  digestPassword,
  isPasswordLengthValid,
  verifyPassword,
} from '../password'

describe('createPasswordSalt', () => {
  it('returns a 16-byte salt as 32 hexadecimal characters', () => {
    expect(createPasswordSalt()).toMatch(/^[0-9a-f]{32}$/)
  })

  it('returns a different salt on each call', () => {
    expect(createPasswordSalt()).not.toBe(createPasswordSalt())
  })
})

describe('digestPassword', () => {
  it('returns a stable 16-character hexadecimal digest', () => {
    const first = digestPassword('demo12345', 'fixed-salt')
    const second = digestPassword('demo12345', 'fixed-salt')

    expect(first).toMatch(/^[0-9a-f]{16}$/)
    expect(first).toBe(second)
  })

  it('changes when the salt changes', () => {
    expect(digestPassword('demo12345', 'salt-a')).not.toBe(digestPassword('demo12345', 'salt-b'))
  })

  it('changes when the password changes', () => {
    expect(digestPassword('demo12345', 'fixed-salt')).not.toBe(
      digestPassword('demo12346', 'fixed-salt'),
    )
  })

  it('handles non-ASCII passwords', () => {
    expect(digestPassword('密码密码', 'fixed-salt')).toMatch(/^[0-9a-f]{16}$/)
  })
})

describe('verifyPassword', () => {
  const salt = 'fixed-salt'
  const digest = digestPassword('demo12345', salt)

  it('accepts the correct password', () => {
    expect(verifyPassword('demo12345', salt, digest)).toBe(true)
  })

  it('rejects a wrong password', () => {
    expect(verifyPassword('demo12346', salt, digest)).toBe(false)
  })

  it('rejects the correct password with a different salt', () => {
    expect(verifyPassword('demo12345', 'another-salt', digest)).toBe(false)
  })
})

describe('isPasswordLengthValid', () => {
  it('accepts the minimum and maximum byte lengths', () => {
    expect(isPasswordLengthValid('a'.repeat(PASSWORD_MIN_BYTES))).toBe(true)
    expect(isPasswordLengthValid('a'.repeat(PASSWORD_MAX_BYTES))).toBe(true)
  })

  it('rejects lengths outside the byte range', () => {
    expect(isPasswordLengthValid('a'.repeat(PASSWORD_MIN_BYTES - 1))).toBe(false)
    expect(isPasswordLengthValid('a'.repeat(PASSWORD_MAX_BYTES + 1))).toBe(false)
  })

  it('counts bytes rather than UTF-16 code units', () => {
    expect(isPasswordLengthValid('密')).toBe(false)
    expect(isPasswordLengthValid('密码密码')).toBe(true)
    expect(isPasswordLengthValid('😀')).toBe(false)
    expect(isPasswordLengthValid('😀😀')).toBe(true)
  })
})
