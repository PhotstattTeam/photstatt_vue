//本地个人计划仓储 CRUD 与兼容测试
//二期切后端仓储后移除本测试文件。

import { beforeEach, describe, expect, it } from 'vitest'

import { FIVE_MINUTES_MS } from '@/utils/time'
import {
  LocalPlanRepository,
  PLANS_STORAGE_KEY_PREFIX,
  PLANS_STORAGE_VERSION,
} from '../local-plan-repository'
import { PlanRepositoryError } from '../plan-repository'

//构造本地测试时间戳
function ts(hour: number, minute: number, second = 0): number {
  return new Date(2026, 10, 30, hour, minute, second).getTime()
}

//验证增删改查、隔离与标签图片兼容
describe('LocalPlanRepository', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('throws when initialized without an email', () => {
    expect(() => new LocalPlanRepository('   ')).toThrow(PlanRepositoryError)
  })

  it('creates plans with floored five-minute grid and forced personal source', async () => {
    const repo = new LocalPlanRepository('  Alice@Example.com ')
    expect(repo.storageKey).toBe(`${PLANS_STORAGE_KEY_PREFIX}alice@example.com`)

    const created = await repo.create({
      title: '  写一期计划\r\n\t对齐模型  ',
      note: '  第一行\r\n第二行  ',
      startAt: ts(9, 7, 31),
      endAt: ts(10, 14, 59),
      status: 'not_started',
    })

    expect(created.id).toBeTruthy()
    expect(created.title).toBe('写一期计划 对齐模型')
    expect(created.note).toBe('第一行\n第二行')
    expect(created.startAt).toBe(ts(9, 5))
    expect(created.endAt).toBe(ts(10, 10))
    expect(created.startAt % FIVE_MINUTES_MS).toBe(0)
    expect(created.endAt % FIVE_MINUTES_MS).toBe(0)
    expect(created.source).toBe('personal')
    expect(await repo.get(created.id)).toEqual(created)
  })

  it('lists plans sorted by startAt ascending', async () => {
    const repo = new LocalPlanRepository('alice@example.com')

    const later = await repo.create({
      title: '下午评审',
      note: '',
      startAt: ts(14, 0),
      endAt: ts(15, 0),
      status: 'not_started',
    })
    const earlier = await repo.create({
      title: '上午编码',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'in_progress',
    })

    const list = await repo.list()
    expect(list.map((p) => p.id)).toEqual([earlier.id, later.id])
  })

  it('rejects invalid titles or invalid time ranges', async () => {
    const repo = new LocalPlanRepository('alice@example.com')

    await expect(
      repo.create({
        title: '   ',
        note: '',
        startAt: ts(9, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })

    await expect(
      repo.create({
        title: '时间倒挂',
        note: '',
        startAt: ts(10, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })

  it('supports partial updates including clearing note and re-validating times', async () => {
    const repo = new LocalPlanRepository('alice@example.com')
    const created = await repo.create({
      title: '原计划',
      note: '原备注',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
    })

    const updated = await repo.update(created.id, {
      note: '',
      status: 'completed',
    })

    expect(updated.title).toBe('原计划')
    expect(updated.note).toBe('')
    expect(updated.status).toBe('completed')
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.updatedAt).toBeGreaterThanOrEqual(created.updatedAt)

    await expect(repo.update(created.id, { startAt: ts(11, 0) })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    })

    await expect(repo.update('missing-id', { title: '不存在' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('hard-deletes existing plans and throws NOT_FOUND for missing id', async () => {
    const repo = new LocalPlanRepository('alice@example.com')
    const created = await repo.create({
      title: '待删除',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
    })

    await repo.remove(created.id)
    expect(await repo.get(created.id)).toBeNull()
    expect(await repo.list()).toEqual([])

    await expect(repo.remove(created.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('isolates data between different normalized user emails', async () => {
    const aliceRepo = new LocalPlanRepository('alice@example.com')
    const aliceUpperRepo = new LocalPlanRepository('ALICE@example.com')
    const bobRepo = new LocalPlanRepository('bob@example.com')

    const alicePlan = await aliceRepo.create({
      title: 'Alice 的计划',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
    })
    const bobPlan = await bobRepo.create({
      title: 'Bob 的计划',
      note: '',
      startAt: ts(11, 0),
      endAt: ts(12, 0),
      status: 'not_started',
    })

    expect((await aliceUpperRepo.list()).map((p) => p.id)).toEqual([alicePlan.id])
    expect((await bobRepo.list()).map((p) => p.id)).toEqual([bobPlan.id])
    expect(await bobRepo.get(alicePlan.id)).toBeNull()
  })

  it('filters invalid items while preserving valid plans and rejects corrupt JSON or future version without overwriting', async () => {
    const repo = new LocalPlanRepository('alice@example.com')

    window.localStorage.setItem(repo.storageKey, 'not-json')
    await expect(repo.list()).rejects.toMatchObject({ code: 'STORAGE_CORRUPTED' })
    await expect(
      repo.create({
        title: '不应覆写',
        note: '',
        startAt: ts(9, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toMatchObject({ code: 'STORAGE_CORRUPTED' })
    expect(window.localStorage.getItem(repo.storageKey)).toBe('not-json')

    const futurePayload = JSON.stringify({ version: 2, plans: [{ id: 'future-1' }] })
    window.localStorage.setItem(repo.storageKey, futurePayload)
    await expect(repo.list()).rejects.toMatchObject({ code: 'UNSUPPORTED_VERSION' })
    await expect(
      repo.create({
        title: '不应覆写高版本',
        note: '',
        startAt: ts(9, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_VERSION' })
    expect(window.localStorage.getItem(repo.storageKey)).toBe(futurePayload)

    window.localStorage.setItem(
      repo.storageKey,
      JSON.stringify({
        version: PLANS_STORAGE_VERSION,
        plans: [
          {
            id: 'valid-1',
            title: '合法计划',
            note: '',
            startAt: ts(9, 0),
            endAt: ts(10, 0),
            status: 'not_started',
            source: 'project',
            createdAt: 1000,
            updatedAt: 1000,
          },
          {
            id: 'broken-range',
            title: '坏数据',
            note: '',
            startAt: ts(11, 0),
            endAt: ts(10, 0),
            status: 'not_started',
            createdAt: 1000,
            updatedAt: 1000,
          },
          {
            id: 'broken-status',
            title: '坏状态',
            note: '',
            startAt: ts(11, 0),
            endAt: ts(12, 0),
            status: 'unknown',
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
      }),
    )

    const loaded = await repo.list()
    expect(loaded).toHaveLength(1)
    expect(loaded[0]?.id).toBe('valid-1')
    expect(loaded[0]?.source).toBe('personal')
    expect(loaded[0]?.tags).toEqual([])
    expect(loaded[0]?.images).toEqual([])
  })

  it('persists custom colored tags and images, preserves them on partial updates and validates inputs', async () => {
    const repo = new LocalPlanRepository('alice@example.com')

    const created = await repo.create({
      title: '准备需求评审材料',
      note: '附上原型图',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
      tags: [{ label: '紧急但不重要', color: '#d97706' }],
      images: [{ src: 'https://example.com/wireframe.png', name: 'wireframe.png' }],
    })

    expect(created.tags).toHaveLength(1)
    expect(created.tags[0]?.label).toBe('紧急但不重要')
    expect(created.tags[0]?.color).toBe('#D97706')
    expect(created.images).toHaveLength(1)
    expect(created.images[0]?.src).toBe('https://example.com/wireframe.png')

    //局部更新状态时应完整保留标签与图片
    const toggled = await repo.update(created.id, { status: 'completed' })
    expect(toggled.tags).toEqual(created.tags)
    expect(toggled.images).toEqual(created.images)

    //更新标签颜色与清空图片
    const edited = await repo.update(created.id, {
      tags: [{ id: created.tags[0]!.id, label: '紧急但不重要', color: '#7C3AED' }],
      images: [],
    })
    expect(edited.tags[0]?.color).toBe('#7C3AED')
    expect(edited.images).toEqual([])

    //拒绝非法标签颜色与不安全图片协议
    await expect(
      repo.create({
        title: '坏颜色',
        note: '',
        startAt: ts(11, 0),
        endAt: ts(12, 0),
        status: 'not_started',
        tags: [{ label: '测试', color: 'not-a-color' }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })

    await expect(
      repo.create({
        title: '危险图片',
        note: '',
        startAt: ts(11, 0),
        endAt: ts(12, 0),
        status: 'not_started',
        images: [{ src: 'javascript:alert(1)', name: 'xss.png' }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })

  it('drops zero-duration plans after 5-minute flooring and surfaces STORAGE_QUOTA_EXCEEDED on quota overflow', async () => {
    const repo = new LocalPlanRepository('quota@example.com')

    window.localStorage.setItem(
      repo.storageKey,
      JSON.stringify({
        version: PLANS_STORAGE_VERSION,
        plans: [
          {
            id: 'same-bucket',
            title: '同 5 分钟桶非法计划',
            note: '',
            startAt: ts(10, 1),
            endAt: ts(10, 4),
            status: 'not_started',
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
      }),
    )

    expect(await repo.list()).toEqual([])

    const quotaStorage: Storage = {
      length: 0,
      clear() {},
      getItem() {
        return null
      },
      key() {
        return null
      },
      removeItem() {},
      setItem() {
        const err = new Error('quota exceeded')
        err.name = 'QuotaExceededError'
        throw err
      },
    }

    const quotaRepo = new LocalPlanRepository('quota@example.com', { storage: quotaStorage })
    await expect(
      quotaRepo.create({
        title: '触发配额溢出',
        note: '',
        startAt: ts(9, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toMatchObject({ code: 'STORAGE_QUOTA_EXCEEDED' })
  })
})
