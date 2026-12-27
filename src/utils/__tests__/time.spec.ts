//测试文件，ai生成，后期需要优化
import { describe, expect, it } from 'vitest'

import {
  FIVE_MINUTES_MS,
  defaultPlanRange,
  floorToFiveMinutes,
  formatPlanDateTime,
  formatPlanRange,
  isValidPlanRange,
} from '../time'

function localTimestamp(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): number {
  return new Date(year, month - 1, day, hour, minute, second).getTime()
}

describe('floorToFiveMinutes', () => {
  it('keeps timestamps already on the grid', () => {
    const timestamp = localTimestamp(2026, 11, 30, 9, 5)
    expect(floorToFiveMinutes(timestamp)).toBe(timestamp)
  })

  it('floors down to the previous five-minute mark', () => {
    expect(floorToFiveMinutes(localTimestamp(2026, 11, 30, 9, 7, 31))).toBe(
      localTimestamp(2026, 11, 30, 9, 5),
    )
  })

  it('does not round up near the next mark', () => {
    expect(floorToFiveMinutes(localTimestamp(2026, 11, 30, 9, 9, 59))).toBe(
      localTimestamp(2026, 11, 30, 9, 5),
    )
  })

  it('is always aligned to the five-minute interval', () => {
    const floored = floorToFiveMinutes(localTimestamp(2026, 11, 30, 9, 7, 31))
    expect(floored % FIVE_MINUTES_MS).toBe(0)
  })
})

describe('defaultPlanRange', () => {
  it('floors the provided time and adds one hour', () => {
    const now = localTimestamp(2026, 11, 30, 9, 7, 31)
    const range = defaultPlanRange(now)

    expect(range.startAt).toBe(localTimestamp(2026, 11, 30, 9, 5))
    expect(range.endAt - range.startAt).toBe(60 * 60_000)
  })

  it('keeps a time that is already on the grid', () => {
    const now = localTimestamp(2026, 11, 30, 9, 5)
    const range = defaultPlanRange(now)

    expect(range.startAt).toBe(now)
    expect(range.endAt).toBe(now + 60 * 60_000)
  })
})

describe('isValidPlanRange', () => {
  it('accepts a range whose end is later than its start', () => {
    expect(isValidPlanRange(1, 2)).toBe(true)
  })

  it('rejects equal, reversed, and non-finite timestamps', () => {
    expect(isValidPlanRange(2, 2)).toBe(false)
    expect(isValidPlanRange(2, 1)).toBe(false)
    expect(isValidPlanRange(Number.NaN, 2)).toBe(false)
    expect(isValidPlanRange(1, Number.POSITIVE_INFINITY)).toBe(false)
  })
})

describe('formatPlanDateTime', () => {
  it('formats a normal local time', () => {
    expect(formatPlanDateTime(localTimestamp(2026, 11, 30, 9, 5))).toBe('2026-11-30 09:05')
  })

  it('formats midnight as 00:00', () => {
    expect(formatPlanDateTime(localTimestamp(2026, 11, 30, 0, 0))).toBe('2026-11-30 00:00')
  })

  it('pads single-digit months, days, hours, and minutes', () => {
    expect(formatPlanDateTime(localTimestamp(2026, 1, 2, 3, 4))).toBe('2026-01-02 03:04')
  })

  it('safely falls back for NaN, Infinity and out-of-range timestamps without throwing', () => {
    expect(formatPlanDateTime(Number.NaN)).toBe('-- --:--')
    expect(formatPlanDateTime(Number.POSITIVE_INFINITY)).toBe('-- --:--')
    expect(formatPlanDateTime(1e20)).toBe('-- --:--')
  })
})

describe('formatPlanRange', () => {
  it('shows only the end time when both ends are on the same day', () => {
    expect(
      formatPlanRange(localTimestamp(2026, 11, 30, 9, 0), localTimestamp(2026, 11, 30, 10, 0)),
    ).toBe('2026-11-30 09:00 - 10:00')
  })

  it('shows both full dates when the range crosses midnight', () => {
    expect(
      formatPlanRange(localTimestamp(2026, 11, 30, 23, 30), localTimestamp(2026, 12, 1, 0, 30)),
    ).toBe('2026-11-30 23:30 - 2026-12-01 00:30')
  })
})
