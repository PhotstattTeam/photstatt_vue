//本文件用于测试 TodoStore：覆盖加载排序、增删改、完成勾选、登出清空内存、多账号隔离及存储失败处理

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PLANS_STORAGE_KEY_PREFIX } from '@/repositories/local-plan-repository'
import { PlanRepositoryError, type PlanRepository } from '@/repositories/plan-repository'
import type { PersonalPlan, PersonalPlanInput } from '@/types/TodoConstant'
import { writeSession } from '@/utils/session'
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

  it('deduplicates concurrent loads, silently reloads when a write interrupts an in-flight load, and ignores stale writes after logout', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    const existingPlan: PersonalPlan = {
      id: 'existing-plan-1',
      title: '服务端已有历史计划',
      note: '',
      startAt: ts(8, 0),
      endAt: ts(9, 0),
      status: 'not_started',
      tags: [],
      images: [],
      source: 'personal',
      createdAt: 500,
      updatedAt: 500,
    }

    const listResolvers: Array<{
      resolve: (plans: PersonalPlan[]) => void
      reject: (error: unknown) => void
    }> = []
    let resolveSlowCreate!: (plan: PersonalPlan) => void
    const listSpy = vi.fn<() => Promise<PersonalPlan[]>>(
      () =>
        new Promise<PersonalPlan[]>((resolve, reject) => {
          listResolvers.push({ resolve, reject })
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

    //首次加载尚未返回时穿插新建计划：立刻解除 loading、显示新计划，并在后台静默补发一次 list
    const created = await asyncTodo.create({
      title: '穿插新建计划',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
    })
    expect(asyncTodo.loading).toBe(false)
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([created.id])
    expect(listSpy).toHaveBeenCalledTimes(2)

    //第一次过期的 load 返回后应被忽略，不能把刚新建的计划冲掉
    listResolvers[0]!.resolve([existingPlan])
    await Promise.all([firstLoad, secondLoad])
    expect(asyncTodo.loading).toBe(false)
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([created.id])

    //后台静默补拉返回最新全量列表后，历史计划与新建计划一并按 startAt 升序恢复
    listResolvers[1]!.resolve([existingPlan, created])
    await Promise.resolve()
    await Promise.resolve()
    expect(asyncTodo.loading).toBe(false)
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([existingPlan.id, created.id])

    //慢速写操作期间登出，写操作完成后不应污染已清空的列表，也不应再触发补拉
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
    expect(listSpy).toHaveBeenCalledTimes(2)
  })

  it('silently reloads when update/remove interrupts a load, handles silent reload failure, and deduplicates create after list', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    const existingPlan: PersonalPlan = {
      id: 'plan-old',
      title: '原有计划',
      note: '',
      startAt: ts(8, 0),
      endAt: ts(9, 0),
      status: 'not_started',
      tags: [],
      images: [],
      source: 'personal',
      createdAt: 100,
      updatedAt: 100,
    }
    const remotePlan: PersonalPlan = {
      id: 'plan-remote',
      title: '其他终端新增计划',
      note: '',
      startAt: ts(10, 0),
      endAt: ts(11, 0),
      status: 'not_started',
      tags: [],
      images: [],
      source: 'personal',
      createdAt: 200,
      updatedAt: 200,
    }

    const listResolvers: Array<{
      resolve: (plans: PersonalPlan[]) => void
      reject: (error: unknown) => void
    }> = []
    let resolveDelayedCreate!: (plan: PersonalPlan) => void

    const listSpy = vi.fn<() => Promise<PersonalPlan[]>>(
      () =>
        new Promise<PersonalPlan[]>((resolve, reject) => {
          listResolvers.push({ resolve, reject })
        }),
    )

    const fakeRepo: PlanRepository = {
      list: listSpy,
      get: async () => null,
      create: (input: PersonalPlanInput) =>
        new Promise<PersonalPlan>((resolve) => {
          resolveDelayedCreate = () =>
            resolve({
              id: 'plan-dup',
              title: input.title,
              note: input.note,
              startAt: input.startAt,
              endAt: input.endAt,
              status: input.status,
              tags: [],
              images: [],
              source: 'personal',
              createdAt: 300,
              updatedAt: 300,
            })
        }),
      update: async (id, patch) => ({
        ...existingPlan,
        title: patch.title ?? existingPlan.title,
        note: patch.note ?? existingPlan.note,
        startAt: patch.startAt ?? existingPlan.startAt,
        endAt: patch.endAt ?? existingPlan.endAt,
        status: patch.status ?? existingPlan.status,
        id,
        updatedAt: 400,
      }),
      remove: async () => {},
    }

    const useAsyncTodo = createTodoStore('todo-async-mutation-edge', {
      createRepository: () => fakeRepo,
    })
    const asyncTodo = useAsyncTodo()

    //1) 在途 load 被 update 打断：静默补拉失败时保留本地修改且不报错
    const firstLoad = asyncTodo.load()
    await asyncTodo.update(existingPlan.id, { status: 'completed' })
    expect(listSpy).toHaveBeenCalledTimes(2)
    expect(asyncTodo.loading).toBe(false)
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([existingPlan.id])

    listResolvers[0]!.resolve([existingPlan, remotePlan])
    await firstLoad
    listResolvers[1]!.reject(new Error('network error'))
    await Promise.resolve()
    await Promise.resolve()
    expect(asyncTodo.plans).toHaveLength(1)
    expect(asyncTodo.plans[0]?.status).toBe('completed')

    //2) 在途 load 被 remove 打断：静默补拉成功后恢复服务端剩余计划
    const thirdLoad = asyncTodo.load()
    await asyncTodo.remove(existingPlan.id)
    expect(listSpy).toHaveBeenCalledTimes(4)
    expect(asyncTodo.plans).toEqual([])

    listResolvers[2]!.resolve([existingPlan, remotePlan])
    await thirdLoad
    listResolvers[3]!.resolve([remotePlan])
    await Promise.resolve()
    await Promise.resolve()
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([remotePlan.id])

    //3) load 先于 create 返回且已包含同 id 新计划时，create 返回后按 id 去重不重复展示
    const fifthLoad = asyncTodo.load()
    const createPromise = asyncTodo.create({
      title: '并发去重测试',
      note: '',
      startAt: ts(12, 0),
      endAt: ts(13, 0),
      status: 'not_started',
    })
    const duplicatedFromServer: PersonalPlan = {
      id: 'plan-dup',
      title: '并发去重测试',
      note: '',
      startAt: ts(12, 0),
      endAt: ts(13, 0),
      status: 'not_started',
      tags: [],
      images: [],
      source: 'personal',
      createdAt: 300,
      updatedAt: 300,
    }
    listResolvers[4]!.resolve([remotePlan, duplicatedFromServer])
    await fifthLoad

    resolveDelayedCreate(duplicatedFromServer)
    await createPromise
    expect(asyncTodo.plans.map((p) => p.id)).toEqual([remotePlan.id, 'plan-dup'])
  })

  it('prevents stale update from resurrecting a deleted plan, returns [] on discarded load, and clears loadError on switch', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    const initialPlan: PersonalPlan = {
      id: 'plan-race-1',
      title: '竞态计划',
      note: '',
      startAt: ts(9, 0),
      endAt: ts(10, 0),
      status: 'not_started',
      tags: [],
      images: [],
      source: 'personal',
      createdAt: 100,
      updatedAt: 100,
    }

    let resolveSlowUpdate!: (plan: PersonalPlan) => void
    let failNextList = false
    let resolveSlowList!: (plans: PersonalPlan[]) => void

    const useRaceTodo = createTodoStore('todo-race-mutation-test', {
      createRepository: () => ({
        list: () => {
          if (failNextList) {
            failNextList = false
            return Promise.reject(new Error('计划列表接口异常'))
          }
          return new Promise<PersonalPlan[]>((resolve) => {
            resolveSlowList = resolve
          })
        },
        get: async () => null,
        create: async () => initialPlan,
        update: () =>
          new Promise<PersonalPlan>((resolve) => {
            resolveSlowUpdate = resolve
          }),
        remove: async () => {},
      }),
    })

    const todo = useRaceTodo()
    const firstLoad = todo.load()
    resolveSlowList([initialPlan])
    await firstLoad
    expect(todo.plans).toHaveLength(1)

    //先发慢 update，再发快 remove；随后慢 update 返回，不得把已删除计划重新写回列表
    const slowUpdate = todo.update('plan-race-1', { status: 'completed' })
    await todo.remove('plan-race-1')
    expect(todo.plans).toEqual([])

    resolveSlowUpdate({ ...initialPlan, status: 'completed' })
    await slowUpdate
    expect(todo.plans).toEqual([])

    //load 失败写入 loadError，登出后立刻清空 loadError
    failNextList = true
    await expect(todo.load()).rejects.toThrow('计划列表接口异常')
    expect(todo.loadError).toBe('计划列表接口异常')

    //丢弃的过期 load 返回空数组而非新账号列表
    const staleLoad = todo.load()
    auth.logout()
    expect(todo.loadError).toBe('')
    resolveSlowList([initialPlan])
    expect(await staleLoad).toEqual([])
  })

  it('manages personal plan groups, unassigns plans on group removal, and clears groups on logout', async () => {
    writeSession({ email: 'group-user@example.com', displayName: 'Group User' })
    const auth = useAuthStore()
    const useGroupedTodo = createTodoStore('todo-with-groups')
    const todo = useGroupedTodo()

    const g1 = await todo.createGroup('日常计划')
    const g2 = await todo.createGroup('学习安排')

    const startAt = new Date(2026, 6, 15, 9, 0).getTime()
    const endAt = new Date(2026, 6, 15, 10, 0).getTime()
    const p1 = await todo.create({
      title: '晨会',
      note: '',
      startAt,
      endAt,
      status: 'not_started',
      groupId: g1.id,
    })
    const p2 = await todo.create({
      title: '读论文',
      note: '',
      startAt: startAt + 3_600_000,
      endAt: endAt + 3_600_000,
      status: 'not_started',
      groupId: g2.id,
    })

    await todo.moveGroup(g2.id, 'up')
    expect(todo.groups.map((g) => g.id)).toEqual([g2.id, g1.id])

    await todo.renameGroup(g1.id, '工作日日常')
    expect(todo.groupMap.get(g1.id)?.name).toBe('工作日日常')

    await todo.removeGroup(g1.id)
    expect(todo.groups.map((g) => g.id)).toEqual([g2.id])
    expect(todo.plans.find((p) => p.id === p1.id)?.groupId).toBeNull()
    expect(todo.plans.find((p) => p.id === p2.id)?.groupId).toBe(g2.id)

    auth.logout()
    expect(todo.groups).toEqual([])
  })

  it('upgrades an in-flight silent group load when a non-silent load joins and surfaces errors', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    let rejectList!: (error: unknown) => void
    const useSilentUpgradeTodo = createTodoStore('todo-silent-upgrade', {
      createGroupRepository: () => ({
        list: () =>
          new Promise((_, reject) => {
            rejectList = reject
          }),
        create: async () => {
          throw new Error('unused')
        },
        update: async () => {
          throw new Error('unused')
        },
        reorder: async () => {
          throw new Error('unused')
        },
        remove: async () => {},
      }),
    })

    const todo = useSilentUpgradeTodo()
    const silentPromise = todo.loadGroups({ silent: true })
    expect(todo.groupsLoading).toBe(false)

    //显式非 silent 拉取复用在途 silent 请求，必须立即点亮 loading 且失败时记录错误
    const explicitPromise = todo.loadGroups()
    expect(todo.groupsLoading).toBe(true)

    rejectList(new Error('计划组加载超时'))
    await expect(Promise.allSettled([silentPromise, explicitPromise])).resolves.toHaveLength(2)
    expect(todo.groupsLoading).toBe(false)
    expect(todo.groupsLoadError).toBe('计划组加载超时')
  })

  it('keeps concurrent group create and rename results and resets loading when fetchList throws synchronously', async () => {
    const auth = useAuthStore()
    await auth.login('demo@photstatt.local', 'demo12345')

    const existingGroup = {
      id: 'grp-existing',
      name: '旧组名',
      order: 0,
      createdAt: 100,
      updatedAt: 100,
    }
    let resolveCreate!: (group: typeof existingGroup) => void
    let resolveRename!: (group: typeof existingGroup) => void

    const useConcurrentGroupTodo = createTodoStore('todo-concurrent-groups', {
      createGroupRepository: () => ({
        list: async () => [existingGroup],
        create: () =>
          new Promise((resolve) => {
            resolveCreate = resolve
          }),
        update: () =>
          new Promise((resolve) => {
            resolveRename = resolve
          }),
        reorder: async () => [],
        remove: async () => {},
      }),
    })

    const todo = useConcurrentGroupTodo()
    await todo.loadGroups()

    const createPromise = todo.createGroup('新建组')
    const renamePromise = todo.renameGroup('grp-existing', '新组名')

    resolveRename({ ...existingGroup, name: '新组名', updatedAt: 200 })
    await renamePromise
    resolveCreate({ id: 'grp-new', name: '新建组', order: 1, createdAt: 201, updatedAt: 201 })
    await createPromise

    expect(todo.groups.map((g) => ({ id: g.id, name: g.name }))).toEqual([
      { id: 'grp-existing', name: '新组名' },
      { id: 'grp-new', name: '新建组' },
    ])

    const useSyncThrowTodo = createTodoStore('todo-sync-throw', {
      createRepository: () => ({
        list: () => {
          throw new Error('同步抛出异常')
        },
        get: async () => null,
        create: async () => {
          throw new Error('unused')
        },
        update: async () => {
          throw new Error('unused')
        },
        remove: async () => {},
      }),
    })
    const syncThrowTodo = useSyncThrowTodo()
    await expect(syncThrowTodo.load()).rejects.toThrow('同步抛出异常')
    expect(syncThrowTodo.loading).toBe(false)
    expect(syncThrowTodo.loadError).toBe('同步抛出异常')
  })
})
