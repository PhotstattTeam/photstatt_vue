//本组件用于个人 Todo（PersonalPlan）前端状态管理：负责加载、增删改、完成勾选与多账号切换隔离
//提示：本文件在二期接入后端时保留，届时只需把默认的 LocalPlanRepository 工厂替换为 HttpPlanRepository，页面层无需改动

import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { LocalPlanRepository } from '@/repositories/local-plan-repository'
import { PlanRepositoryError, type PlanRepository } from '@/repositories/plan-repository'
import type { PersonalPlan, PersonalPlanInput } from '@/types/TodoConstant'
import { useAuthStore } from './auth'

//外部可注入的依赖配置，方便测试替换存储或仓储，也方便二期切换为后端 HTTP 仓储
export interface TodoStoreDependencies {
  createRepository?: (email: string) => PlanRepository
  storage?: Storage
  useAuth?: typeof useAuthStore
}

//将计划列表统一按开始时间升序排列，开始时间相同则按创建时间升序
function sortPlansByStartAt(plans: PersonalPlan[]): PersonalPlan[] {
  return [...plans].sort((a, b) => a.startAt - b.startAt || a.createdAt - b.createdAt)
}
//提示：用 [...plans] 先拷贝再 sort，避免直接修改原数组顺序引发 Vue 响应式副作用

//Todo Store 工厂：支持自定义 storeId 与依赖注入
export function createTodoStore(storeId = 'todo', deps: TodoStoreDependencies = {}) {
  return defineStore(storeId, () => {
    const auth = (deps.useAuth ?? useAuthStore)()

    //当前账号下的个人计划列表与加载状态
    const plans = ref<PersonalPlan[]>([])
    const loading = ref(false)

    //派生统计，供首页顶部展示总数、已完成与待处理数量
    const totalCount = computed(() => plans.value.length)
    const completedCount = computed(
      () => plans.value.filter((plan) => plan.status === 'completed').length,
    )
    const pendingCount = computed(
      () =>
        plans.value.filter(
          (plan) => plan.status !== 'completed' && plan.status !== 'cancelled',
        ).length,
    )
    //解释：待处理数量只统计“未开始”和“进行中”，把“已完成”和“已取消”排除在外

    //缓存当前绑定邮箱对应的仓储实例，避免每次增删改都重复 new 一遍
    let boundEmail = ''
    let repository: PlanRepository | null = null
    //递增请求序号：每次拉取、写入或切换账号都会 +1，用来作废更早发出的慢请求
    let requestSeq = 0

    //构建指定邮箱的仓储实例（一期按邮箱分键存 localStorage，二期直接替换为后端仓储）
    function buildRepository(email: string): PlanRepository {
      if (deps.createRepository) {
        return deps.createRepository(email)
      }
      return new LocalPlanRepository(email, { storage: deps.storage })
    }

    //按当前登录邮箱获取对应仓储；未登录返回 null
    function resolveRepository(): PlanRepository | null {
      const email = auth.currentEmail
      if (!email) {
        boundEmail = ''
        repository = null
        return null
      }
      if (!repository || boundEmail !== email) {
        boundEmail = email
        repository = buildRepository(email)
      }
      return repository
    }
    //提示：这里做了一层惰性绑定——就算页面刷新后直接调用 load/create，也能按当前会话邮箱自动建好对应仓储

    //写操作前置检查：必须已登录才能操作个人计划
    function requireRepository(): PlanRepository {
      const repo = resolveRepository()
      if (!repo) {
        throw new PlanRepositoryError('VALIDATION_ERROR', '请先登录后再操作个人计划')
      }
      return repo
    }

    //清空内存中的计划列表并重置仓储绑定（注意：不会删除 localStorage 里的持久化数据）
    function clear(): void {
      requestSeq += 1
      boundEmail = ''
      repository = null
      plans.value = []
      loading.value = false
    }

    //从当前账号仓储拉取全部个人计划并按开始时间升序排序
    async function load(): Promise<PersonalPlan[]> {
      const email = auth.currentEmail
      const repo = resolveRepository()
      if (!email || !repo) {
        clear()
        return []
      }

      const seq = ++requestSeq
      loading.value = true
      try {
        const list = await repo.list()
        //仅当请求仍属于最新批次且账号未切换时才回写内存
        if (seq === requestSeq && auth.currentEmail === email) {
          plans.value = sortPlansByStartAt(list)
        }
        return plans.value
      } finally {
        if (seq === requestSeq) {
          loading.value = false
        }
      }
    }
    //提示：这里的 seq + email 双重校验是为了防异步串台——比如 A 账号的 load 还没返回就切到 B 账号或登出了，老请求回来时直接丢弃，既不覆盖新数据也不把新请求的 loading 提前关掉

    //新建个人计划，成功后直接同步并重排内存列表
    async function create(input: PersonalPlanInput): Promise<PersonalPlan> {
      const repo = requireRepository()
      const created = await repo.create(input)
      requestSeq += 1
      plans.value = sortPlansByStartAt([...plans.value, created])
      return created
    }
    //提示：先等 repo.create 落盘成功再改内存，这样存储配额满报错时内存列表不会被脏数据污染；requestSeq += 1 用于作废此前尚未返回的旧 load

    //部分更新个人计划，成功后替换内存对应项并重新按开始时间排序
    async function update(id: string, patch: Partial<PersonalPlanInput>): Promise<PersonalPlan> {
      const repo = requireRepository()
      const updated = await repo.update(id, patch)
      requestSeq += 1

      const exists = plans.value.some((plan) => plan.id === id)
      const nextPlans = exists
        ? plans.value.map((plan) => (plan.id === id ? updated : plan))
        : [...plans.value, updated]
      plans.value = sortPlansByStartAt(nextPlans)
      return updated
    }
    //提示：如果更新了 startAt 顺序可能会变，所以替换后统一重排；exists 兜底兼容“尚未 load 就直接 update”的场景

    //硬删除个人计划，成功后同步从内存列表移除
    async function remove(id: string): Promise<void> {
      const repo = requireRepository()
      await repo.remove(id)
      requestSeq += 1
      plans.value = plans.value.filter((plan) => plan.id !== id)
    }

    //列表勾选完成状态：一期约定勾选框只在「未开始」与「已完成」之间切换
    async function toggleComplete(plan: PersonalPlan, checked: boolean): Promise<PersonalPlan> {
      return update(plan.id, {
        status: checked ? 'completed' : 'not_started',
      })
    }
    //提示：编辑抽屉里仍可手动切到四态（未开始/进行中/已完成/已取消），这里只管列表勾选框的快捷切换

    //同步监听登录邮箱变化：登出立即清空内存，登录或切换账号立即重置并拉取新账号数据
    watch(
      () => auth.currentEmail,
      (nextEmail, prevEmail) => {
        if (nextEmail === prevEmail) return
        if (!nextEmail) {
          clear()
          return
        }
        requestSeq += 1
        boundEmail = nextEmail
        repository = buildRepository(nextEmail)
        plans.value = []
        void load()
      },
      { flush: 'sync' },
    )
    //提示：特意开了 flush: 'sync'，保证调用 auth.logout() 或切号的那一瞬间就立刻把上一个用户的 plans 清空，不会在页面切换间隙闪现别人的日程

    return {
      plans,
      loading,
      totalCount,
      completedCount,
      pendingCount,
      load,
      create,
      update,
      remove,
      toggleComplete,
      clear,
    }
  })
}

//导出默认 Todo Store 实例，供首页与编辑抽屉直接使用
export const useTodoStore = createTodoStore()
