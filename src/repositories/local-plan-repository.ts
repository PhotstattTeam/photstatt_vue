import type { PersonalPlan, PersonalPlanInput } from '@/types/TodoConstant'
import { isPlanStatus, normalizeNote, normalizeTitle } from '@/utils/plan'
import { floorToFiveMinutes, isValidPlanRange } from '@/utils/time'
import { PlanRepositoryError, type PlanRepository } from './plan-repository'

export const PLANS_STORAGE_KEY_PREFIX = 'photstatt.phase1.plans.v1.'
export const PLANS_STORAGE_VERSION = 1
export const MAX_PLAN_TITLE_LENGTH = 200
export const MAX_PLAN_NOTE_LENGTH = 2000

interface StoredPlanPayload {
  version: number
  plans: PersonalPlan[]
}

export interface LocalPlanRepositoryOptions {
  storage?: Storage
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

function charLength(value: string): number {
  return [...value].length
}

function clonePlan(plan: PersonalPlan): PersonalPlan {
  return { ...plan }
}

function sortPlansByStartAt(plans: PersonalPlan[]): PersonalPlan[] {
  return [...plans].sort((a, b) => a.startAt - b.startAt || a.createdAt - b.createdAt)
}

function createPlanId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function resolveDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function toValidPlan(value: unknown): PersonalPlan | null {
  if (!isRecord(value)) return null

  const id = typeof value.id === 'string' ? value.id.trim() : ''
  const title = typeof value.title === 'string' ? normalizeTitle(value.title) : ''
  const note = typeof value.note === 'string' ? normalizeNote(value.note) : ''
  const startAt = value.startAt
  const endAt = value.endAt
  const status = value.status
  const createdAt = value.createdAt
  const updatedAt = value.updatedAt

  if (
    !id ||
    charLength(title) < 1 ||
    charLength(title) > MAX_PLAN_TITLE_LENGTH ||
    charLength(note) > MAX_PLAN_NOTE_LENGTH ||
    typeof startAt !== 'number' ||
    typeof endAt !== 'number' ||
    !isValidPlanRange(startAt, endAt) ||
    !isPlanStatus(status) ||
    typeof createdAt !== 'number' ||
    !Number.isFinite(createdAt) ||
    typeof updatedAt !== 'number' ||
    !Number.isFinite(updatedAt)
  ) {
    return null
  }

  return {
    id,
    title,
    note,
    startAt: floorToFiveMinutes(startAt),
    endAt: floorToFiveMinutes(endAt),
    status,
    source: 'personal',
    createdAt,
    updatedAt,
  }
}

function validateAndNormalizeInput(input: PersonalPlanInput): PersonalPlanInput {
  const title = normalizeTitle(input.title)
  const note = normalizeNote(input.note)

  if (charLength(title) < 1 || charLength(title) > MAX_PLAN_TITLE_LENGTH) {
    throw new PlanRepositoryError(
      'VALIDATION_ERROR',
      `标题须为 1–${MAX_PLAN_TITLE_LENGTH} 个字符`,
    )
  }
  if (charLength(note) > MAX_PLAN_NOTE_LENGTH) {
    throw new PlanRepositoryError(
      'VALIDATION_ERROR',
      `备注不能超过 ${MAX_PLAN_NOTE_LENGTH} 个字符`,
    )
  }
  if (!Number.isFinite(input.startAt) || !Number.isFinite(input.endAt)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '开始和结束时间必须为合法时间戳')
  }

  const startAt = floorToFiveMinutes(input.startAt)
  const endAt = floorToFiveMinutes(input.endAt)
  if (!isValidPlanRange(startAt, endAt)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '结束时间必须晚于开始时间')
  }

  if (!isPlanStatus(input.status)) {
    throw new PlanRepositoryError('VALIDATION_ERROR', '计划状态不合法')
  }

  return {
    title,
    note,
    startAt,
    endAt,
    status: input.status,
  }
}

/**
 * 基于 localStorage 的个人计划仓储，按归一化邮箱分键实现本地用户隔离。
 * 二期接入后端后由 HttpPlanRepository 替换（非离线端可删除本实现）。
 */
export class LocalPlanRepository implements PlanRepository {
  readonly storageKey: string
  private readonly storageOverride?: Storage

  constructor(email: string, options: LocalPlanRepositoryOptions = {}) {
    const normalizedEmail = normalizeEmail(email)
    if (!normalizedEmail) {
      throw new PlanRepositoryError('VALIDATION_ERROR', '初始化个人计划仓储需要有效的用户邮箱')
    }

    this.storageKey = `${PLANS_STORAGE_KEY_PREFIX}${normalizedEmail}`
    this.storageOverride = options.storage
  }

  private getStorage(): Storage | null {
    return this.storageOverride ?? resolveDefaultStorage()
  }

  private readPlans(): PersonalPlan[] {
    const storage = this.getStorage()
    if (!storage) return []

    let raw: string | null
    try {
      raw = storage.getItem(this.storageKey)
    } catch {
      return []
    }
    if (!raw) return []

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return []
    }

    if (
      !isRecord(parsed) ||
      parsed.version !== PLANS_STORAGE_VERSION ||
      !Array.isArray(parsed.plans)
    ) {
      return []
    }

    const seen = new Set<string>()
    const plans: PersonalPlan[] = []
    for (const item of parsed.plans) {
      const plan = toValidPlan(item)
      if (!plan || seen.has(plan.id)) continue
      seen.add(plan.id)
      plans.push(plan)
    }

    return sortPlansByStartAt(plans)
  }

  private writePlans(plans: PersonalPlan[]): void {
    const storage = this.getStorage()
    if (!storage) {
      throw new PlanRepositoryError('STORAGE_UNAVAILABLE', '当前环境不支持本地存储')
    }

    const payload: StoredPlanPayload = {
      version: PLANS_STORAGE_VERSION,
      plans: sortPlansByStartAt(plans),
    }

    try {
      storage.setItem(this.storageKey, JSON.stringify(payload))
    } catch {
      throw new PlanRepositoryError(
        'STORAGE_UNAVAILABLE',
        '无法保存个人计划，请检查浏览器存储权限或可用空间',
      )
    }
  }

  async list(): Promise<PersonalPlan[]> {
    return this.readPlans().map(clonePlan)
  }

  async get(id: string): Promise<PersonalPlan | null> {
    const found = this.readPlans().find((plan) => plan.id === id)
    return found ? clonePlan(found) : null
  }

  async create(input: PersonalPlanInput): Promise<PersonalPlan> {
    const normalized = validateAndNormalizeInput(input)
    const now = Date.now()
    const created: PersonalPlan = {
      id: createPlanId(),
      ...normalized,
      source: 'personal',
      createdAt: now,
      updatedAt: now,
    }

    const plans = this.readPlans()
    this.writePlans([...plans, created])
    return clonePlan(created)
  }

  async update(id: string, patch: Partial<PersonalPlanInput>): Promise<PersonalPlan> {
    const plans = this.readPlans()
    const index = plans.findIndex((plan) => plan.id === id)
    const current = index >= 0 ? plans[index] : undefined

    if (!current) {
      throw new PlanRepositoryError('NOT_FOUND', '计划不存在')
    }

    const merged = validateAndNormalizeInput({
      title: patch.title !== undefined ? patch.title : current.title,
      note: patch.note !== undefined ? patch.note : current.note,
      startAt: patch.startAt !== undefined ? patch.startAt : current.startAt,
      endAt: patch.endAt !== undefined ? patch.endAt : current.endAt,
      status: patch.status !== undefined ? patch.status : current.status,
    })

    const updated: PersonalPlan = {
      ...current,
      ...merged,
      source: 'personal',
      updatedAt: Date.now(),
    }

    const nextPlans = [...plans]
    nextPlans[index] = updated
    this.writePlans(nextPlans)
    return clonePlan(updated)
  }

  async remove(id: string): Promise<void> {
    const plans = this.readPlans()
    const nextPlans = plans.filter((plan) => plan.id !== id)

    if (nextPlans.length === plans.length) {
      throw new PlanRepositoryError('NOT_FOUND', '计划不存在')
    }

    this.writePlans(nextPlans)
  }
}
