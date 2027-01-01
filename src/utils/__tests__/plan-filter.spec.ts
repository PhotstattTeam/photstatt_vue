//个人计划词条、日期与标签筛选测试
//二期新增筛选项时同步补齐用例。

import { beforeEach, describe, expect, it } from 'vitest'

import {
  UNGROUPED_PLAN_GROUP_ID,
  type AssignedProjectPlan,
  type PersonalPlan,
  type PlanGroup,
  type PlanStatus,
} from '@/types/TodoConstant'
import {
  buildWorkspaceFilterStorageKey,
  buildWorkspaceGroupBuckets,
  clearWorkspaceFilterState,
  DEFAULT_WORKSPACE_FILTER_STATE,
  filterPlans,
  hasActivePlanFilter,
  isPlanActiveOnDate,
  matchesPlanKeyword,
  matchesPlanTag,
  readGroupViewPreferences,
  readWorkspaceFilterState,
  resolveVirtualProjectGroupId,
  writeGroupViewPreferences,
  writeWorkspaceFilterState,
} from '../plan-filter'

//构造本地时区时间戳辅助函数
function localTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime()
}

//构造测试用个人计划对象
function makePlan(
  overrides: Partial<PersonalPlan> & { id: string; title: string; status?: PlanStatus },
): PersonalPlan {
  const startAt = overrides.startAt ?? localTime(2026, 6, 15, 10, 0)
  const endAt = overrides.endAt ?? localTime(2026, 6, 15, 11, 0)
  return {
    note: '',
    status: 'not_started',
    tags: [],
    images: [],
    source: 'personal',
    startAt,
    endAt,
    createdAt: startAt - 60_000,
    updatedAt: startAt - 60_000,
    ...overrides,
  }
}

//验证词条、日期与标签组合筛选
describe('plan-filter', () => {
  const plans: PersonalPlan[] = [
    // 6/14 22:00 - 6/15 00:00（零点边界，不应命中 6/15）
    makePlan({
      id: 'ended-at-midnight',
      title: '昨夜发布检查',
      note: '线上回归',
      startAt: localTime(2026, 6, 14, 22, 0),
      endAt: localTime(2026, 6, 15, 0, 0),
      status: 'completed',
    }),
    // 6/14 23:00 - 6/16 09:00（跨天覆盖 6/14、6/15、6/16）
    makePlan({
      id: 'cross-days',
      title: '跨天数据迁移',
      note: '涵盖 Vue 与 Pinia 联调',
      startAt: localTime(2026, 6, 14, 23, 0),
      endAt: localTime(2026, 6, 16, 9, 0),
      status: 'in_progress',
    }),
    // 6/15 14:00 - 6/15 16:00（当日单段计划）
    makePlan({
      id: 'same-day',
      title: '评审 Insights 页面',
      note: '核对暗黑主题对比度',
      startAt: localTime(2026, 6, 15, 14, 0),
      endAt: localTime(2026, 6, 15, 16, 0),
      status: 'not_started',
    }),
    // 6/17 09:00 - 6/17 10:00（未来日期）
    makePlan({
      id: 'future-day',
      title: '整理周报',
      note: '同步给团队',
      startAt: localTime(2026, 6, 17, 9, 0),
      endAt: localTime(2026, 6, 17, 10, 0),
      status: 'cancelled',
    }),
  ]

  it('returns shallow copy when no criteria are active', () => {
    expect(hasActivePlanFilter({ keyword: '   ', date: null })).toBe(false)

    const result = filterPlans(plans, { keyword: '   ', date: null })
    expect(result).toEqual(plans)
    expect(result).not.toBe(plans)
  })

  it('matches keyword across title and note case-insensitively with multi-term AND', () => {
    expect(hasActivePlanFilter({ keyword: 'insights' })).toBe(true)
    expect(matchesPlanKeyword(plans[2]!, 'INSIGHTS 暗黑')).toBe(true)
    expect(matchesPlanKeyword(plans[1]!, 'vue 迁移')).toBe(true)
    expect(matchesPlanKeyword(plans[1]!, 'vue 暗黑')).toBe(false)

    const filtered = filterPlans(plans, { keyword: '  vue  pinia ' })
    expect(filtered.map((item) => item.id)).toEqual(['cross-days'])
  })

  it('does not falsely match text glued across title and note boundary', () => {
    const boundaryPlan = makePlan({
      id: 'boundary',
      title: '前端',
      note: '测试',
    })
    expect(matchesPlanKeyword(boundaryPlan, '端测')).toBe(false)
    expect(matchesPlanKeyword(boundaryPlan, '前端 测试')).toBe(true)
  })

  it('matches plans active on selected date including multi-day spans and respects midnight boundary', () => {
    const june15 = localTime(2026, 6, 15, 0, 0)
    const june16 = localTime(2026, 6, 16, 0, 0)
    const june17 = localTime(2026, 6, 17, 0, 0)

    expect(isPlanActiveOnDate(plans[0]!, june15)).toBe(false)
    expect(isPlanActiveOnDate(plans[1]!, june15)).toBe(true)
    expect(isPlanActiveOnDate(plans[1]!, june16)).toBe(true)

    expect(filterPlans(plans, { date: june15 }).map((item) => item.id)).toEqual([
      'cross-days',
      'same-day',
    ])
    expect(filterPlans(plans, { date: june17 }).map((item) => item.id)).toEqual(['future-day'])
  })

  it('combines keyword and effective date with AND semantics', () => {
    const june15 = localTime(2026, 6, 15, 0, 0)
    expect(hasActivePlanFilter({ keyword: '迁移', date: june15 })).toBe(true)

    const matched = filterPlans(plans, { keyword: '迁移', date: june15 })
    expect(matched.map((item) => item.id)).toEqual(['cross-days'])

    const missed = filterPlans(plans, { keyword: '周报', date: june15 })
    expect(missed).toEqual([])
  })

  it('matches keyword in custom tags and filters by custom tag label', () => {
    const taggedPlans: PersonalPlan[] = [
      makePlan({
        id: 'tagged-1',
        title: '回复临时邮件',
        tags: [{ id: 'tag-1', label: '紧急但不重要', color: '#D97706' }],
      }),
      makePlan({
        id: 'tagged-2',
        title: '重构核心架构',
        tags: [{ id: 'tag-2', label: '重要不紧急', color: '#2563EB' }],
      }),
    ]

    expect(hasActivePlanFilter({ tag: '紧急但不重要' })).toBe(true)
    expect(matchesPlanKeyword(taggedPlans[0]!, '紧急但不重要')).toBe(true)
    expect(matchesPlanTag(taggedPlans[0]!, '紧急但不重要')).toBe(true)
    expect(matchesPlanTag(taggedPlans[1]!, '紧急但不重要')).toBe(false)

    const byTag = filterPlans(taggedPlans, { tag: '紧急但不重要' })
    expect(byTag.map((p) => p.id)).toEqual(['tagged-1'])

    const combined = filterPlans(taggedPlans, { keyword: '架构', tag: '重要不紧急' })
    expect(combined.map((p) => p.id)).toEqual(['tagged-2'])
  })
})

//验证虚拟项目计划组聚合、本地偏好读写与来源/分组/状态筛选
describe('workspace group buckets & extended filters', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  function makeProjectPlan(overrides: Partial<AssignedProjectPlan> = {}): AssignedProjectPlan {
    return {
      id: 'proj-p-1',
      title: '接口联调',
      note: '对齐接口字段',
      startAt: localTime(2026, 6, 15, 11, 0),
      endAt: localTime(2026, 6, 15, 13, 0),
      status: 'in_progress',
      tags: [],
      images: [],
      source: 'project',
      projectId: 'proj-alpha',
      projectName: 'ConsiliumOus',
      subProjectId: 'sub-fe',
      subProjectName: '前端 1',
      projectArchived: false,
      progress: 40,
      progressManualOverride: false,
      tasks: [],
      createdAt: 2000,
      updatedAt: 2000,
      ...overrides,
    }
  }

  it('aggregates virtual project groups, hides archived projects, and respects virtual order preference', () => {
    const groups: PlanGroup[] = [
      { id: 'g-daily', name: '日常计划', order: 0, createdAt: 100, updatedAt: 100 },
    ]
    const pDaily = makePlan({ id: 'p-daily', title: '晨会', groupId: 'g-daily' })
    const pUngrouped = makePlan({ id: 'p-ungrouped', title: '杂项', groupId: null })
    const projA = makeProjectPlan({
      id: 'proj-a',
      projectId: 'p-a',
      projectName: 'Alpha',
      subProjectId: 'fe',
      subProjectName: '前端',
    })
    const projB = makeProjectPlan({
      id: 'proj-b',
      projectId: 'p-b',
      projectName: 'Beta',
      subProjectId: 'be',
      subProjectName: '后端',
    })
    const projArchived = makeProjectPlan({
      id: 'proj-old',
      projectId: 'p-old',
      projectName: '已归档项目',
      projectArchived: true,
    })

    const bucketBId = resolveVirtualProjectGroupId(projB)
    const buckets = buildWorkspaceGroupBuckets(
      [pDaily, pUngrouped, projA, projB, projArchived],
      groups,
      { virtualGroupOrder: [bucketBId] },
    )

    expect(buckets.map((b) => [b.kind, b.label, b.readOnly, b.plans.length])).toEqual([
      ['personal', '日常计划', false, 1],
      ['ungrouped', '未分组', false, 1],
      ['project', 'Beta / 后端', true, 1],
      ['project', 'Alpha / 前端', true, 1],
    ])
  })

  it('persists group view preferences per email and filters by source, groupId, and status', () => {
    writeGroupViewPreferences('Alice@Example.com', {
      collapsedIds: ['g-1', 'g-1', '  '],
      virtualGroupOrder: ['__project__:p1:s1'],
    })
    expect(readGroupViewPreferences('alice@example.com')).toEqual({
      collapsedIds: ['g-1'],
      virtualGroupOrder: ['__project__:p1:s1'],
    })
    expect(readGroupViewPreferences('bob@example.com')).toEqual({
      collapsedIds: [],
      virtualGroupOrder: [],
    })

    const p1 = makePlan({ id: 'p1', title: '日常', groupId: 'g-1', status: 'not_started' })
    const p2 = makePlan({ id: 'p2', title: '已完成', groupId: null, status: 'completed' })
    const proj = makeProjectPlan({ id: 'p3', status: 'in_progress' })
    const archivedProj = makeProjectPlan({ id: 'p4', projectArchived: true })
    const all = [p1, p2, proj, archivedProj]
    const validGroups = new Set(['g-1'])

    expect(hasActivePlanFilter({ source: 'project' })).toBe(true)
    expect(hasActivePlanFilter({ source: 'all', status: 'all' })).toBe(false)
    expect(filterPlans(all, { source: 'project' }, validGroups).map((p) => p.id)).toEqual(['p3'])
    expect(filterPlans(all, { source: 'personal' }, validGroups).map((p) => p.id)).toEqual([
      'p1',
      'p2',
    ])
    expect(
      filterPlans(all, { groupId: UNGROUPED_PLAN_GROUP_ID }, validGroups).map((p) => p.id),
    ).toEqual(['p2'])
    expect(filterPlans(all, { status: 'completed' }, validGroups).map((p) => p.id)).toEqual(['p2'])
  })

  it('persists workspace filter state in sessionStorage per email and sanitizes invalid data', () => {
    window.sessionStorage.clear()
    const key = buildWorkspaceFilterStorageKey('Alice@Example.com')

    writeWorkspaceFilterState('Alice@Example.com', {
      keyword: '评审',
      date: localTime(2026, 6, 15, 0, 0),
      tag: '  重要不紧急 ',
      groupId: '  g-daily  ',
      source: 'project',
      status: 'in_progress',
    })

    expect(readWorkspaceFilterState('alice@example.com')).toEqual({
      keyword: '评审',
      date: localTime(2026, 6, 15, 0, 0),
      tag: '重要不紧急',
      groupId: 'g-daily',
      source: 'project',
      status: 'in_progress',
    })
    expect(readWorkspaceFilterState('bob@example.com')).toEqual(DEFAULT_WORKSPACE_FILTER_STATE)

    //写入全默认筛选条件时主动移除键
    writeWorkspaceFilterState('alice@example.com', { ...DEFAULT_WORKSPACE_FILTER_STATE })
    expect(window.sessionStorage.getItem(key)).toBeNull()

    //损坏 JSON 与非法字段安全回退
    window.sessionStorage.setItem(key, '{broken json')
    expect(readWorkspaceFilterState('alice@example.com')).toEqual(DEFAULT_WORKSPACE_FILTER_STATE)

    window.sessionStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        keyword: 123,
        date: 'bad',
        tag: '   ',
        groupId: '',
        source: 'unknown',
        status: 'invalid',
      }),
    )
    expect(readWorkspaceFilterState('alice@example.com')).toEqual(DEFAULT_WORKSPACE_FILTER_STATE)

    writeWorkspaceFilterState('alice@example.com', {
      ...DEFAULT_WORKSPACE_FILTER_STATE,
      source: 'personal',
    })
    expect(window.sessionStorage.getItem(key)).not.toBeNull()
    clearWorkspaceFilterState('alice@example.com')
    expect(window.sessionStorage.getItem(key)).toBeNull()
  })
})
