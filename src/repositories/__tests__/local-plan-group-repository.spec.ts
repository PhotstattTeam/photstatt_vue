//个人计划组本地仓储单元测试：验证增删改、排序、重名拦截与账号隔离

import { beforeEach, describe, expect, it } from 'vitest'

import {
  LocalPlanGroupRepository,
  PLAN_GROUPS_STORAGE_KEY_PREFIX,
  PLAN_GROUPS_STORAGE_VERSION,
} from '../local-plan-group-repository'
import { PlanGroupRepositoryError } from '../plan-repository'

describe('LocalPlanGroupRepository', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('rejects empty email and isolates groups by normalized email', async () => {
    expect(() => new LocalPlanGroupRepository('   ')).toThrow(PlanGroupRepositoryError)

    const aliceA = new LocalPlanGroupRepository(' Alice@Example.com ')
    const aliceB = new LocalPlanGroupRepository('alice@example.com')
    const bob = new LocalPlanGroupRepository('bob@example.com')

    expect(aliceA.storageKey).toBe(`${PLAN_GROUPS_STORAGE_KEY_PREFIX}alice@example.com`)

    await aliceA.create({ name: '日常计划' })
    expect((await aliceB.list()).map((g) => g.name)).toEqual(['日常计划'])
    expect(await bob.list()).toEqual([])
  })

  it('supports create, rename, reorder, remove, and duplicate name protection', async () => {
    const repo = new LocalPlanGroupRepository('user@example.com')

    const g1 = await repo.create({ name: '日常计划' })
    const g2 = await repo.create({ name: '学习提升' })
    const g3 = await repo.create({ name: '健康运动' })

    expect((await repo.list()).map((g) => [g.name, g.order])).toEqual([
      ['日常计划', 0],
      ['学习提升', 1],
      ['健康运动', 2],
    ])

    await expect(repo.create({ name: '  日常计划  ' })).rejects.toMatchObject({
      name: 'PlanGroupRepositoryError',
      code: 'DUPLICATE_NAME',
    })

    const renamed = await repo.update(g2.id, { name: '技术阅读' })
    expect(renamed.name).toBe('技术阅读')

    await expect(repo.update(g3.id, { name: '技术阅读' })).rejects.toMatchObject({
      code: 'DUPLICATE_NAME',
    })

    const reordered = await repo.reorder([g3.id, g1.id])
    expect(reordered.map((g) => [g.id, g.order])).toEqual([
      [g3.id, 0],
      [g1.id, 1],
      [g2.id, 2],
    ])

    await repo.remove(g1.id)
    expect((await repo.list()).map((g) => [g.id, g.order])).toEqual([
      [g3.id, 0],
      [g2.id, 1],
    ])

    await expect(repo.remove('missing-id')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('rejects corrupted or unsupported-version storage payload without overwriting, and filters invalid items', async () => {
    const repo = new LocalPlanGroupRepository('broken@example.com')
    window.localStorage.setItem(repo.storageKey, '{bad json')
    await expect(repo.list()).rejects.toMatchObject({ code: 'STORAGE_CORRUPTED' })
    await expect(repo.create({ name: '不应覆写' })).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
    })
    expect(window.localStorage.getItem(repo.storageKey)).toBe('{bad json')

    const futurePayload = JSON.stringify({ version: 2, groups: [{ id: 'g-future', name: '未来' }] })
    window.localStorage.setItem(repo.storageKey, futurePayload)
    await expect(repo.list()).rejects.toMatchObject({ code: 'UNSUPPORTED_VERSION' })
    expect(window.localStorage.getItem(repo.storageKey)).toBe(futurePayload)

    window.localStorage.setItem(
      repo.storageKey,
      JSON.stringify({
        version: PLAN_GROUPS_STORAGE_VERSION,
        groups: [
          { id: 'g-1', name: '有效组', order: 2, createdAt: 100, updatedAt: 100 },
          { id: 'g-2', name: '   ', order: 0, createdAt: 100, updatedAt: 100 },
          { id: 'g-3', name: '有效组', order: 1, createdAt: 100, updatedAt: 100 },
        ],
      }),
    )
    expect((await repo.list()).map((g) => [g.id, g.name, g.order])).toEqual([['g-1', '有效组', 0]])
  })
})
