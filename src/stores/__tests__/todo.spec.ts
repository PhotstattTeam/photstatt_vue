//本文件用于测试 TodoStore：覆盖加载排序、增删改、完成勾选、登出清空内存、多账号隔离及存储失败处理

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PLANS_STORAGE_KEY_PREFIX } from '@/repositories/local-plan-repository'
import { PlanRepositoryError, type PlanRepository } from '@/repositories/plan-repository'
import type { PersonalPlan, PersonalPlanInput } from '@/types/TodoConstant'
import { useAuthStore } from '../auth'
import { createTodoStore, useTodoStore } from '../todo'

//构造测试用本地时间戳，便于断言时间排序
function ts(hour: number, minute: number): number {
  return new Date(2026, 11, 1, hour, minute, 0).getTime()
}

//模拟写入受限的 Storage，用于验证持久化失败时不会污染内存列表
function createBrokenWriteStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem() {
      throw new Error('QuotaExceededError')
    },
  }
}

describe('TodoStore', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setActivePinia(createPinia())
  })

  it('returns empty plans and rejects writes when unauthenticated', async () => {
    const todo = useTodoStore()

    expect(await todo.load()).toEqual([])
    expect(todo.plans).toEqual([])
    expect(todo.totalCount).toBe(0)

    await expect(
      todo.create({
        title: '未登录测试',
        note: '',
        startAt: ts(9, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toMatchObject({
      name: 'PlanRepositoryError',
      code: 'VALIDATION_ERROR',
    })
  })

  it('creates, updates, toggles completion, and removes plans while keeping startAt ascending order', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    const todo = useTodoStore()

    const afternoon = await todo.create({
      title: '下午接口联调',
      note: '检查边界条件',
      startAt: ts(14, 0),
      endAt: ts(15, 0),
      status: 'not_started',
    })
    const morning = await todo.create({
      title: '上午写单测',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'in_progress',
    })

    //按开始时间升序排列，上午任务应排在下午任务前面
    expect(todo.plans.map((p) => p.id)).toEqual([morning.id, afternoon.id])
    expect(todo.totalCount).toBe(2)
    expect(todo.completedCount).toBe(0)
    expect(todo.pendingCount).toBe(2)

    //勾选完成与取消完成只在 not_started 与 completed 之间切换
    const completed = await todo.toggleComplete(afternoon, true)
    expect(completed.status).toBe('completed')
    expect(todo.completedCount).toBe(1)
    expect(todo.pendingCount).toBe(1)

    const unchecked = await todo.toggleComplete(completed, false)
    expect(unchecked.status).toBe('not_started')
    expect(todo.completedCount).toBe(0)

    //将下午计划改期到更早时间，验证列表自动重排并可清空备注
    const rescheduled = await todo.update(afternoon.id, {
      note: '',
      startAt: ts(8, 0),
      endAt: ts(8, 30),
    })
    expect(rescheduled.note).toBe('')
    expect(todo.plans.map((p) => p.id)).toEqual([afternoon.id, morning.id])

    //删除其中一条后，内存与本地存储同步更新
    await todo.remove(morning.id)
    expect(todo.plans.map((p) => p.id)).toEqual([afternoon.id])

    const reloaded = await todo.load()
    expect(reloaded.map((p) => p.id)).toEqual([afternoon.id])
  })

  it('clears in-memory plans immediately on logout while keeping persisted data for next login', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    const todo = useTodoStore()
    const created = await todo.create({
      title: '登出留存验证',
      note: '',
      startAt: ts(10, 0),
      endAt: ts(11, 0),
      status: 'not_started',
    })
    expect(todo.plans).toHaveLength(1)

    //登出时内存立即清空，但 localStorage 中对应邮箱的计划键仍保留
    auth.logout()
    expect(todo.plans).toEqual([])
    expect(
      window.localStorage.getItem(`${PLANS_STORAGE_KEY_PREFIX}demo@photstatt.local`),
    ).not.toBeNull()

    //重新登录后重新加载出原有计划
    await auth.login('demo@photstatt.local', 'demo12345')
    await todo.load()
    expect(todo.plans.map((p) => p.id)).toEqual([created.id])
  })

  it('isolates plans across different accounts when switching users', async () => {
    const auth = useAuthStore()
    const todo = useTodoStore()

    await auth.register({
      email: 'alice@example.com',
      displayName: 'Alice',
      password: 'alice-password',
    })
    const alicePlan = await todo.create({
      title: 'Alice 的个人计划',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
    })

    auth.logout()
    expect(todo.plans).toEqual([])

    await auth.register({
      email: 'bob@example.com',
      displayName: 'Bob',
      password: 'bob-password',
    })
    await todo.load()
    expect(todo.plans).toEqual([])

    const bobPlan = await todo.create({
      title: 'Bob 的个人计划',
      note: '',
      startAt: ts(11, 0),
      endAt: ts(12, 0),
      status: 'not_started',
    })
    expect(todo.plans.map((p) => p.id)).toEqual([bobPlan.id])

    //切回 Alice 后只看到 Alice 自己的计划，确保不同用户数据严格隔离
    auth.logout()
    await auth.login('alice@example.com', 'alice-password')
    await todo.load()
    expect(todo.plans.map((p) => p.id)).toEqual([alicePlan.id])
  })

  it('propagates STORAGE_UNAVAILABLE without mutating in-memory plans when persistence fails', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    const useBrokenTodo = createTodoStore('todo-broken-write', {
      storage: createBrokenWriteStorage(),
    })
    const brokenTodo = useBrokenTodo()

    await expect(
      brokenTodo.create({
        title: '写入受限测试',
        note: '',
        startAt: ts(9, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toBeInstanceOf(PlanRepositoryError)

    await expect(
      brokenTodo.create({
        title: '写入受限测试',
        note: '',
        startAt: ts(9, 0),
        endAt: ts(10, 0),
        status: 'not_started',
      }),
    ).rejects.toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
    })

    expect(brokenTodo.plans).toEqual([])
  })

  it('deduplicates concurrent loads, clears loading on interleaved writes, and ignores stale writes after logout', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    let resolveList!: (plans: PersonalPlan[]) => void
    let resolveSlowCreate!: (plan: PersonalPlan) => void
    const listSpy = vi.fn<() => Promise<PersonalPlan[]>>(
      () =>
        new Promise<PersonalPlan[]>((resolve) => {
          resolveList = resolve
        }),
    )

    let createCount = 0
    const fakeRepo: PlanRepository = {
      list: listSpy,
      get: async () => null,
      create: (input: PersonalPlanInput) => {
        createCount += 1
        const created: PersonalPlan = {
          id: `plan-async-${createCount}`,
          title: input.title,
          note: input.note,
          startAt: input.startAt,
          endAt: input.endAt,
          status: input.status,
          tags: [],
          images: [],
          source: 'personal',
          createdAt: 1000 + createCount,
          updatedAt: 1000 + createCount,
        }
        if (createCount === 1) {
          return Promise.resolve(created)
        }
        return new Promise<PersonalPlan>((resolve) => {
          resolveSlowCreate = () => resolve(created)
        })
      },
      update: async () => {
        throw new Error('not used')
      },
      remove: async () => {},
    }

    const useAsyncTodo = createTodoStore('todo-async-concurrency', {
      createRepository: () => fakeRepo,
    })
    const asyncTodo = useAsyncTodo()

    //并发两次 load 仅触发一次底层 list 请求
    const firstLoad = asyncTodo.load()
    const secondLoad = asyncTodo.load()
    expect(asyncTodo.loading).toBe(true)
    expect(listSpy).toHaveBeenCalledTimes(1)

    //加载尚未结束时穿插写操作，不应导致 loading 永久卡死
    const created = await asyncTodo.create({
      title: '穿插新建计划',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
    })
    expect(asyncTodo.loading).toBe(false)
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([created.id])

    //旧 load 返回后应被丢弃，不覆盖新数据且保持 loading 为 false
    resolveList([
      {
        id: 'stale-plan',
        title: '过期拉取数据',
        note: '',
        startAt: ts(8, 0),
        endAt: ts(9, 0),
        status: 'not_started',
        tags: [],
        images: [],
        source: 'personal',
        createdAt: 500,
        updatedAt: 500,
      },
    ])
    await Promise.all([firstLoad, secondLoad])
    expect(asyncTodo.loading).toBe(false)
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([created.id])

    //慢速写操作期间登出，写操作完成后不应污染已清空的列表
    const slowCreatePromise = asyncTodo.create({
      title: '登出前慢写入',
      note: '',
      startAt: ts(11, 0),
      endAt: ts(12, 0),
      status: 'not_started',
    })
    auth.logout()
    expect(asyncTodo.plans).toEqual([])

    resolveSlowCreate({} as PersonalPlan)
    await slowCreatePromise
    expect(asyncTodo.plans).toEqual([])
  })
})
