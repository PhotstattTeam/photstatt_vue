//个人计划与个人计划组仓储抽象接口及统一异常类
//一期由 LocalPlanRepository 与 LocalPlanGroupRepository 实现，二期接入后端时替换为 HTTP 实现。

import type {
  PersonalPlan,
  PersonalPlanInput,
  PlanGroup,
  PlanGroupInput,
} from '@/types/TodoConstant'

//定义个人计划仓储错误码与异常类
export type PlanRepositoryErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'STORAGE_UNAVAILABLE'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'STORAGE_CORRUPTED'
  | 'UNSUPPORTED_VERSION'

export class PlanRepositoryError extends Error {
  readonly code: PlanRepositoryErrorCode

  constructor(code: PlanRepositoryErrorCode, message: string) {
    super(message)
    this.name = 'PlanRepositoryError'
    this.code = code
  }
}

//定义个人计划仓储抽象契约
export interface PlanRepository {
  list(): Promise<PersonalPlan[]>
  get(id: string): Promise<PersonalPlan | null>
  create(input: PersonalPlanInput): Promise<PersonalPlan>
  update(id: string, patch: Partial<PersonalPlanInput>): Promise<PersonalPlan>
  remove(id: string): Promise<void>
  clearGroupReferences?(groupId: string): Promise<PersonalPlan[]>
}

//定义个人计划组仓储错误码与异常类
export type PlanGroupRepositoryErrorCode =
  | 'NOT_FOUND'
  | 'DUPLICATE_NAME'
  | 'VALIDATION_ERROR'
  | 'STORAGE_UNAVAILABLE'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'STORAGE_CORRUPTED'
  | 'UNSUPPORTED_VERSION'

export class PlanGroupRepositoryError extends Error {
  readonly code: PlanGroupRepositoryErrorCode

  constructor(code: PlanGroupRepositoryErrorCode, message: string) {
    super(message)
    this.name = 'PlanGroupRepositoryError'
    this.code = code
  }
}
//业务层据此区分重名冲突、参数非法、记录缺失与存储故障

//定义个人计划组仓储抽象契约
export interface PlanGroupRepository {
  list(): Promise<PlanGroup[]>
  create(input: PlanGroupInput): Promise<PlanGroup>
  update(id: string, patch: Partial<PlanGroupInput>): Promise<PlanGroup>
  reorder(orderedIds: readonly string[]): Promise<PlanGroup[]>
  remove(id: string): Promise<void>
}
//仅存储用户自建计划组；虚拟“项目计划组”由运行时实时聚合，不落库
