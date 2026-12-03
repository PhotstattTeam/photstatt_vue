//测试文件，ai生成，后期需要优化
import { describe, expect, it } from 'vitest'

import { PLAN_STATUSES } from '../../types/TodoConstant'
import { isPlanStatus, normalizeNote, normalizeTitle } from '../plan'

describe('normalizeTitle', () => {
  it('trims leading and trailing whitespace', () => {
    expect(normalizeTitle('   写一期计划   ')).toBe('写一期计划')
  })

  it('turns pasted line breaks and tabs into a single space', () => {
    expect(normalizeTitle('第一行\r\n第二行\t第三列')).toBe('第一行 第二行 第三列')
  })

  it('collapses consecutive control whitespace into one space', () => {
    expect(normalizeTitle('A\r\n\r\n\t\tB')).toBe('A B')
  })

  it('preserves intentional multiple spaces', () => {
    expect(normalizeTitle('A  B')).toBe('A  B')
  })

  it('returns an empty string for blank input', () => {
    expect(normalizeTitle('   \r\n\t  ')).toBe('')
  })
})

describe('normalizeNote', () => {
  it('trims the note and normalizes CRLF to LF', () => {
    expect(normalizeNote('  第一行\r\n第二行  ')).toBe('第一行\n第二行')
  })

  it('keeps intentional blank lines', () => {
    expect(normalizeNote('A\r\n\r\nB')).toBe('A\n\nB')
  })

  it('does not remove internal tabs', () => {
    expect(normalizeNote('A\tB')).toBe('A\tB')
  })

  it('returns an empty string for blank input', () => {
    expect(normalizeNote('   \r\n  ')).toBe('')
  })
})

describe('isPlanStatus', () => {
  it('accepts every declared plan status', () => {
    for (const status of PLAN_STATUSES) {
      expect(isPlanStatus(status)).toBe(true)
    }
  })

  it('rejects old camelCase values and non-status values', () => {
    expect(isPlanStatus('notStarted')).toBe(false)
    expect(isPlanStatus('inProgress')).toBe(false)
    expect(isPlanStatus(' in_progress')).toBe(false)
    expect(isPlanStatus('')).toBe(false)
    expect(isPlanStatus(null)).toBe(false)
    expect(isPlanStatus(undefined)).toBe(false)
    expect(isPlanStatus(0)).toBe(false)
    expect(isPlanStatus({})).toBe(false)
    expect(isPlanStatus([])).toBe(false)
  })
})
