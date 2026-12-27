//个人计划与个人计划组前端状态管理：负责加载、增删改、完成勾选、计划组排序与多账号隔离
//二期接入后端时只需把默认的 LocalPlanRepository 与 LocalPlanGroupRepository 工厂替换为 HTTP 仓储，页面层不动。

import { computed, ref, watch, type Ref } from 'vue'
import { defineStore } from 'pinia'

import { LocalPlanGroupRepository } from '@/repositories/local-plan-group-repository'
import { LocalPlanRepository } from '@/repositories/local-plan-repository'
import {
  PlanGroupRepositoryError,
  PlanRepositoryError,
  type PlanGroupRepository,
  type PlanRepository,
} from '@/repositories/plan-repository'
import type { PersonalPlan, PersonalPlanInput, PlanGroup } from '@/types/TodoConstant'
import { sortPlanGroups, sortPlansByStartAt } from '@/utils/plan'
import { getPlanSummary } from '@/utils/plan-insights'
import { useAuthStore } from './auth'

//外部可注入的依赖配置，方便测试替换存储或仓储，也方便二期切换为后端 HTTP 仓储
export interface TodoStoreDependencies {
  createRepository?: (email: string) => PlanRepository
  createGroupRepository?: (email: string) => PlanGroupRepository
  storage?: Storage
  useAuth?: typeof useAuthStore
}

export interface LoadPlansOptions {
  silent?: boolean
}

//按 id 插入或替换计划并保持开始时间升序，避免并发加载与新建同时命中同一条记录时重复展示
function upsertPlan(plans: PersonalPlan[], item: PersonalPlan): PersonalPlan[] {
  const exists = plans.some((plan) => plan.id === item.id)
  const nextPlans = exists
    ? plans.map((plan) => (plan.id === item.id ? item : plan))
    : [...plans, item]
  return sortPlansByStartAt(nextPlans)
}

//泛型账号作用域异步列表控制器：统一管理并发去重、silent 升级、写打断静默补拉与加载状态
interface ScopedAsyncListOptions<T> {
  items: Ref<T[]>
  loading: Ref<boolean>
  loadError: Ref<string>
  fallbackErrorMessage: string
  sort: (list: readonly T[]) => T[]
  getCurrentEmail: () => string
  hasRepository: () => boolean
  fetchList: () => Promise<T[]>
  onUnauthenticated?: () => void
}

function createScopedAsyncList<T>(options: ScopedAsyncListOptions<T>) {
  let requestSeq = 0
  let activeLoadSeq: number | null = null
  let inFlight: {
    email: string
    seq: number
    silent: boolean
    promise: Promise<T[]>
  } | null = null

  function invalidate(): void {
    activeLoadSeq = null
    inFlight = null
    options.loading.value = false
  }

  function advanceAndClear(clearItems = true): void {
    requestSeq += 1
    invalidate()
    options.loadError.value = ''
    if (clearItems) {
      options.items.value = []
    }
  }

  async function load(loadOptions: LoadPlansOptions = {}): Promise<T[]> {
    const email = options.getCurrentEmail()
    if (!email || !options.hasRepository()) {
      if (options.onUnauthenticated) {
        options.onUnauthenticated()
      } else {
        options.items.value = []
        options.loadError.value = ''
      }
      return []
    }

    const silent = loadOptions.silent === true
    //同账号已有最新批次的在途拉取时直接复用；若非 silent 调用复用了 silent 请求则同步升级 loading 与错误提示权
    if (inFlight && inFlight.email === email && inFlight.seq === requestSeq) {
      if (!silent && inFlight.silent) {
        inFlight.silent = false
        options.loadError.value = ''
        activeLoadSeq = inFlight.seq
        options.loading.value = true
      }
      return inFlight.promise
    }

    const seq = ++requestSeq
    if (!silent) {
      options.loadError.value = ''
      activeLoadSeq = seq
      options.loading.value = true
    }

    const requestPromise = options.fetchList()
    const flight = {
      email,
      seq,
      silent,
      promise: Promise.resolve<T[]>([]),
    }

    flight.promise = (async () => {
      try {
        const list = await requestPromise
        //仅当请求仍属于最新批次且账号未切换时才回写内存，否则返回空数组防止串出新账号数据
        if (seq === requestSeq && options.getCurrentEmail() === email) {
          options.loadError.value = ''
          options.items.value = options.sort(list)
          return options.items.value
        }
        return []
      } catch (error: unknown) {
        if (seq === requestSeq && options.getCurrentEmail() === email && !flight.silent) {
          options.loadError.value =
            error instanceof Error && error.message.trim()
              ? error.message.trim()
              : options.fallbackErrorMessage
        }
        throw error
      } finally {
        if (activeLoadSeq === seq) {
          activeLoadSeq = null
          options.loading.value = false
        }
        if (inFlight?.seq === seq) {
          inFlight = null
        }
      }
    })()

    inFlight = flight
    return flight.promise
  }

  function applyMutation(email: string, updater: (current: T[]) => T[]): void {
    const interrupted = inFlight !== null && inFlight.email === email
    requestSeq += 1
    invalidate()
    options.items.value = options.sort(updater(options.items.value))
    if (interrupted) {
      void load({ silent: true }).catch(() => {})
    }
  }

  return {
    load,
    applyMutation,
    invalidate,
    advanceAndClear,
  }
}

//Todo Store 工厂：支持自定义 storeId 与依赖注入
export function createTodoStore(storeId = 'todo', deps: TodoStoreDependencies = {}) {
  return defineStore(storeId, () => {
    const auth = (deps.useAuth ?? useAuthStore)()

    //当前账号下的个人计划与自建计划组列表及加载状态
    const plans = ref<PersonalPlan[]>([])
    const loading = ref(false)
    const loadError = ref('')
    const groups = ref<PlanGroup[]>([])
    const groupsLoading = ref(false)
    const groupsLoadError = ref('')

    const groupMap = computed(() => new Map(groups.value.map((group) => [group.id, group])))

    //复用 getPlanSummary 一次计算派生汇总统计，同时保留计数别名兼容现有视图
    const summary = computed(() => getPlanSummary(plans.value))
    const totalCount = computed(() => summary.value.totalCount)
    const completedCount = computed(() => summary.value.completedCount)
    const pendingCount = computed(() => summary.value.pendingCount)

    //缓存当前绑定邮箱对应的仓储实例，避免每次增删改都重复 new 一遍
    let boundEmail = ''
    let repository: PlanRepository | null = null
    let groupRepository: PlanGroupRepository | null = null
    const itemMutationSeq = new Map<string, number>()
    let groupMutationSeq = 0

    //构建指定邮箱的计划与计划组仓储实例（一期按邮箱分键存 localStorage，二期直接替换为后端仓储）
    function buildRepository(email: string): PlanRepository {
      if (deps.createRepository) {
        return deps.createRepository(email)
      }
      return new LocalPlanRepository(email, { storage: deps.storage })
    }

    function buildGroupRepository(email: string): PlanGroupRepository {
      if (deps.createGroupRepository) {
        return deps.createGroupRepository(email)
      }
      return new LocalPlanGroupRepository(email, { storage: deps.storage })
    }

    //按当前登录邮箱惰性绑定计划与计划组仓储；未登录返回 null
    function ensureRepositories(): void {
      const email = auth.currentEmail
      if (!email) {
        boundEmail = ''
        repository = null
        groupRepository = null
        return
      }
      if (!repository || !groupRepository || boundEmail !== email) {
        boundEmail = email
        repository = buildRepository(email)
        groupRepository = buildGroupRepository(email)
      }
    }

    function resolveRepository(): PlanRepository | null {
      ensureRepositories()
      return repository
    }

    function resolveGroupRepository(): PlanGroupRepository | null {
      ensureRepositories()
      return groupRepository
    }
    //提示：惰性绑定保证页面刷新后直接调用 load/create/loadGroups 也能按当前会话邮箱建好对应仓储

    //写操作前置检查：必须已登录才能操作个人计划或计划组
    function requireRepository(): { email: string; repo: PlanRepository } {
      const email = auth.currentEmail
      const repo = resolveRepository()
      if (!email || !repo) {
        throw new PlanRepositoryError('VALIDATION_ERROR', '请先登录后再操作个人计划')
      }
      return { email, repo }
    }

    function requireGroupRepository(): { email: string; repo: PlanGroupRepository } {
      const email = auth.currentEmail
      const repo = resolveGroupRepository()
      if (!email || !repo) {
        throw new PlanGroupRepositoryError('VALIDATION_ERROR', '请先登录后再管理个人计划组')
      }
      return { email, repo }
    }

    const planListController = createScopedAsyncList<PersonalPlan>({
      items: plans,
      loading,
      loadError,
      fallbackErrorMessage: '加载个人计划失败，请稍后重试',
      sort: sortPlansByStartAt,
      getCurrentEmail: () => auth.currentEmail,
      hasRepository: () => resolveRepository() !== null,
      fetchList: () => resolveRepository()!.list(),
      onUnauthenticated: () => clear(),
    })

    const groupListController = createScopedAsyncList<PlanGroup>({
      items: groups,
      loading: groupsLoading,
      loadError: groupsLoadError,
      fallbackErrorMessage: '加载个人计划组失败，请稍后重试',
      sort: sortPlanGroups,
      getCurrentEmail: () => auth.currentEmail,
      hasRepository: () => resolveGroupRepository() !== null,
      fetchList: () => resolveGroupRepository()!.list(),
    })

    //清空内存中的计划与计划组列表并重置仓储绑定（注意：不会删除 localStorage 里的持久化数据）
    function clear(): void {
      planListController.advanceAndClear(true)
      groupListController.advanceAndClear(true)
      itemMutationSeq.clear()
      groupMutationSeq += 1
      boundEmail = ''
      repository = null
      groupRepository = null
    }

    //从当前账号仓储拉取全部个人计划并按开始时间升序排序
    function load(options: LoadPlansOptions = {}): Promise<PersonalPlan[]> {
      return planListController.load(options)
    }

    //新建个人计划，成功后直接同步并重排内存列表
    async function create(input: PersonalPlanInput): Promise<PersonalPlan> {
      const { email, repo } = requireRepository()
      const created = await repo.create(input)
      if (auth.currentEmail !== email) {
        return created
      }
      planListController.applyMutation(email, (current) => upsertPlan(current, created))
      return created
    }
    //提示：等待落盘后校验当前邮箱未切换再写内存，避免二期慢接口切号时把旧账号数据串入新账号列表

    //部分更新个人计划，成功后替换内存对应项并重新按开始时间排序
    async function update(id: string, patch: Partial<PersonalPlanInput>): Promise<PersonalPlan> {
      const { email, repo } = requireRepository()
      const mutationSeq = (itemMutationSeq.get(id) ?? 0) + 1
      itemMutationSeq.set(id, mutationSeq)

      const updated = await repo.update(id, patch)
      if (auth.currentEmail !== email || itemMutationSeq.get(id) !== mutationSeq) {
        return updated
      }
      planListController.applyMutation(email, (current) => upsertPlan(current, updated))
      return updated
    }
    //提示：通过单条计划递增序号拦截乱序回写，避免慢 update 晚于 remove 返回时复活已删计划

    //硬删除个人计划，成功后同步从内存列表移除
    async function remove(id: string): Promise<void> {
      const { email, repo } = requireRepository()
      const mutationSeq = (itemMutationSeq.get(id) ?? 0) + 1
      itemMutationSeq.set(id, mutationSeq)

      await repo.remove(id)
      if (auth.currentEmail !== email || itemMutationSeq.get(id) !== mutationSeq) {
        return
      }
      planListController.applyMutation(email, (current) =>
        current.filter((plan) => plan.id !== id),
      )
    }

    //列表勾选完成状态：未人工覆盖且无任务时同步设置进度 100/0，保留人工覆盖或任务自动进度不被误改
    async function toggleComplete(plan: PersonalPlan, checked: boolean): Promise<PersonalPlan> {
      const hasTasks = Array.isArray(plan.tasks) && plan.tasks.length > 0
      const shouldSyncProgress = !hasTasks && plan.progressManualOverride !== true
      return update(plan.id, {
        status: checked ? 'completed' : 'not_started',
        ...(shouldSyncProgress ? { progress: checked ? 100 : 0 } : {}),
      })
    }
    //提示：编辑抽屉里仍可手动切到四态（未开始/进行中/已完成/已取消），这里只管列表勾选框的快捷切换

    //在指定账号计划仓储上解除目标计划组的全部关联（供 removeGroup 与外部单独调用复用）
    async function unassignGroupOnRepository(
      email: string,
      repo: PlanRepository,
      groupId: string,
    ): Promise<void> {
      const normalized = groupId.trim()
      if (!normalized) return
      if (typeof repo.clearGroupReferences === 'function') {
        const nextPlans = await repo.clearGroupReferences(normalized)
        if (auth.currentEmail !== email) return
        planListController.applyMutation(email, () => nextPlans)
        return
      }
      //未实现批量解绑接口的仓储先读取全量列表再逐条清除，防止仅靠内存 plans 漏掉未加载记录
      const allPlans = await repo.list()
      const affected = allPlans.filter((plan) => plan.groupId === normalized)
      for (const plan of affected) {
        const updated = await repo.update(plan.id, { groupId: null })
        if (auth.currentEmail === email) {
          planListController.applyMutation(email, (current) => upsertPlan(current, updated))
        }
      }
    }

    //删除个人计划组后，将该组下全部计划移至“未分组”（不删除计划本身）
    async function unassignGroup(groupId: string): Promise<void> {
      const { email, repo } = requireRepository()
      await unassignGroupOnRepository(email, repo, groupId)
    }

    //加载当前账号全部自建计划组（去重同账号并发拉取）
    function loadGroups(options: LoadPlansOptions = {}): Promise<PlanGroup[]> {
      return groupListController.load(options)
    }

    //新建、重命名、排序与删除自建计划组（先解绑原组计划引用再删组，防止删组成功但解绑失败留下悬空 groupId）
    async function createGroup(name: string): Promise<PlanGroup> {
      const { email, repo } = requireGroupRepository()
      const seq = ++groupMutationSeq
      const created = await repo.create({ name })
      if (auth.currentEmail !== email || seq !== groupMutationSeq) return created
      groupListController.applyMutation(email, (current) => [
        ...current.filter((item) => item.id !== created.id),
        created,
      ])
      return created
    }

    async function renameGroup(id: string, name: string): Promise<PlanGroup> {
      const { email, repo } = requireGroupRepository()
      const seq = ++groupMutationSeq
      const updated = await repo.update(id, { name })
      if (auth.currentEmail !== email || seq !== groupMutationSeq) return updated
      groupListController.applyMutation(email, (current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      )
      return updated
    }

    async function reorderGroups(orderedIds: readonly string[]): Promise<PlanGroup[]> {
      const { email, repo } = requireGroupRepository()
      const seq = ++groupMutationSeq
      const reordered = await repo.reorder(orderedIds)
      if (auth.currentEmail !== email || seq !== groupMutationSeq) return reordered
      groupListController.applyMutation(email, () => reordered)
      return reordered
    }

    async function moveGroup(id: string, direction: 'up' | 'down'): Promise<PlanGroup[]> {
      const ids = groups.value.map((group) => group.id)
      const index = ids.indexOf(id)
      if (index < 0) return groups.value
      const targetIndex = direction === 'up' ? index - 1 : index + 1
      if (targetIndex < 0 || targetIndex >= ids.length) return groups.value

      const nextIds = [...ids]
      const currentId = nextIds[index]!
      nextIds[index] = nextIds[targetIndex]!
      nextIds[targetIndex] = currentId
      return reorderGroups(nextIds)
    }

    async function removeGroup(id: string): Promise<void> {
      const { email, repo } = requireGroupRepository()
      const { repo: planRepo } = requireRepository()
      const seq = ++groupMutationSeq
      await unassignGroupOnRepository(email, planRepo, id)
      await repo.remove(id)
      if (auth.currentEmail !== email || seq !== groupMutationSeq) return
      groupListController.applyMutation(email, (current) =>
        current.filter((item) => item.id !== id),
      )
    }
    //先解绑再删组（解绑幂等，即便删组失败也不会留下悬空 groupId；且切号只跳过内存回写，不中断原账号清理）

    //同步监听登录邮箱变化：登出立即清空内存，登录或切换账号立即重置并拉取新账号数据
    watch(
      () => auth.currentEmail,
      (nextEmail, prevEmail) => {
        if (nextEmail === prevEmail) return
        if (!nextEmail) {
          clear()
          return
        }
        planListController.advanceAndClear(true)
        groupListController.advanceAndClear(true)
        itemMutationSeq.clear()
        groupMutationSeq += 1
        boundEmail = nextEmail
        repository = buildRepository(nextEmail)
        groupRepository = buildGroupRepository(nextEmail)
        void load().catch(() => {})
        void loadGroups({ silent: true }).catch(() => {})
      },
      { flush: 'sync' },
    )
    //提示：特意开了 flush: 'sync'，保证调用 auth.logout() 或切号的那一瞬间就立刻把上一个用户的 plans 与 groups 清空

    return {
      plans,
      loading,
      loadError,
      groups,
      groupMap,
      groupsLoading,
      groupsLoadError,
      summary,
      totalCount,
      completedCount,
      pendingCount,
      load,
      create,
      update,
      remove,
      toggleComplete,
      unassignGroup,
      loadGroups,
      createGroup,
      renameGroup,
      reorderGroups,
      moveGroup,
      removeGroup,
      clear,
    }
  })
}

//导出默认 Todo Store 实例，供首页与编辑抽屉直接使用
export const useTodoStore = createTodoStore()
