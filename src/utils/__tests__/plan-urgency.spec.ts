//个人计划紧急度判定与斜纹映射单元测试

import { describe, expect, it } from 'vitest'

import {
  countUrgentPlans,
  DEADLINE_SOON_WINDOW_MS,
  getHighestPlanUrgency,
  getPlanUrgency,
  resolveUrgencyCardVariant,
} from '../plan-urgency'

//固定基准时间便于边界测试
const BASE_NOW = new Date(2026, 5, 15, 12, 0, 0, 0).getTime()

//验证单条紧急度、最高紧急度聚合与卡片类名
describe('plan-urgency', () => {
  it('classifies overdue, 24h deadline_soon and normal plans accurately', () => {
    expect(getPlanUrgency({ status: 'not_started', endAt: BASE_NOW - 1 }, BASE_NOW)).toBe('overdue')
    expect(getPlanUrgency({ status: 'in_progress', endAt: BASE_NOW }, BASE_NOW)).toBe(
      'deadline_soon',
    )
    expect(
      getPlanUrgency({ status: 'not_started', endAt: BASE_NOW + DEADLINE_SOON_WINDOW_MS }, BASE_NOW),
    ).toBe('deadline_soon')
    expect(
      getPlanUrgency(
        { status: 'not_started', endAt: BASE_NOW + DEADLINE_SOON_WINDOW_MS + 1 },
        BASE_NOW,
      ),
    ).toBe('normal')
  })

  it('always returns normal for completed or cancelled plans regardless of endAt', () => {
    expect(getPlanUrgency({ status: 'completed', endAt: BASE_NOW - 10_000 }, BASE_NOW)).toBe(
      'normal',
    )
    expect(getPlanUrgency({ status: 'cancelled', endAt: BASE_NOW + 60_000 }, BASE_NOW)).toBe(
      'normal',
    )
  })

  it('resolves highest urgency priority, counts and card stripe classes', () => {
    const onlyNormal = [{ status: 'not_started' as const, endAt: BASE_NOW + 48 * 3600_000 }]
    const withDeadline = [
      ...onlyNormal,
      { status: 'in_progress' as const, endAt: BASE_NOW + 2 * 3600_000 },
    ]
    const withOverdue = [
      ...withDeadline,
      { status: 'not_started' as const, endAt: BASE_NOW - 3600_000 },
    ]

    expect(getHighestPlanUrgency(onlyNormal, BASE_NOW)).toBe('normal')
    expect(getHighestPlanUrgency(withDeadline, BASE_NOW)).toBe('deadline_soon')
    expect(getHighestPlanUrgency(withOverdue, BASE_NOW)).toBe('overdue')

    expect(countUrgentPlans(withOverdue, BASE_NOW)).toEqual({
      overdueCount: 1,
      deadlineSoonCount: 1,
    })

    expect(resolveUrgencyCardVariant('normal')).toBe('default')
    expect(resolveUrgencyCardVariant('deadline_soon')).toBe('deadline')
    expect(resolveUrgencyCardVariant('overdue')).toBe('overdue')
  })

  it('ignores archived project plans when computing urgency and counts', () => {
    const archivedOverdue = {
      status: 'not_started' as const,
      endAt: BASE_NOW - 3600_000,
      source: 'project' as const,
      projectArchived: true,
    }
    const activeDeadlineSoon = {
      status: 'in_progress' as const,
      endAt: BASE_NOW + 3600_000,
      source: 'project' as const,
      projectArchived: false,
    }

    expect(getPlanUrgency(archivedOverdue, BASE_NOW)).toBe('normal')
    expect(getHighestPlanUrgency([archivedOverdue], BASE_NOW)).toBe('normal')
    expect(countUrgentPlans([archivedOverdue, activeDeadlineSoon], BASE_NOW)).toEqual({
      overdueCount: 0,
      deadlineSoonCount: 1,
    })
  })
})
