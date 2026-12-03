import type { PersonalPlan, PersonalPlanInput } from '@/types/TodoConstant'

export type PlanRepositoryErrorCode = 'NOT_FOUND' | 'VALIDATION_ERROR' | 'STORAGE_UNAVAILABLE'

/**
 * 个人计划仓储统一异常，便于业务层区分不存在、校验失败与存储故障。
 */
export class PlanRepositoryError extends Error {
  readonly code: PlanRepositoryErrorCode

  constructor(code: PlanRepositoryErrorCode, message: string) {
    super(message)
    this.name = 'PlanRepositoryError'
    this.code = code
  }
}

/**
 * 个人计划仓储抽象接口。
 * 一期由 LocalPlanRepository 实现，二期接入后端时由 HttpPlanRepository 替换。
 */
export interface PlanRepository {
  list(): Promise<PersonalPlan[]>
  get(id: string): Promise<PersonalPlan | null>
  create(input: PersonalPlanInput): Promise<PersonalPlan>
  update(id: string, patch: Partial<PersonalPlanInput>): Promise<PersonalPlan>
  remove(id: string): Promise<void>
}
