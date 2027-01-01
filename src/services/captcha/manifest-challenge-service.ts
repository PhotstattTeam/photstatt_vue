//基于 public/captcha/manifest.json 的动态 key/value 图像验证服务（MVP 本地实现）
//二期接入后端时由 HttpChallengeService 替换，UI 组件与 composable 无需修改

import { createPrefixedId } from '@/utils/storage'
import {
  CAPTCHA_GRID_SIZE,
  loadCaptchaManifest,
  parseCaptchaManifest,
} from './manifest-loader'
import {
  CaptchaPoolError,
  type CaptchaChallenge,
  type CaptchaManifest,
  type CaptchaManifestItem,
  type ChallengePurpose,
  type ChallengeResult,
  type ChallengeSelection,
  type ChallengeService,
} from './types'

interface ChallengeRecordTile {
  id: string
  itemKey: string
  value: string
  src: string
  alt: string
}

interface ChallengeRecord {
  id: string
  purpose: ChallengePurpose
  targetValue: string
  prompt: string
  tiles: ChallengeRecordTile[]
  answerIds: Set<string>
  createdAt: number
  expiresAt: number
  attempts: number
  maxAttempts: number
  used: boolean
}

export interface ManifestChallengeServiceOptions {
  //测试或自定义场景可直接注入静态清单；不传时按环境读取 manifest.json
  manifest?: CaptchaManifest
  //自定义清单加载器
  loadManifest?: () => Promise<CaptchaManifest>
  now?: () => number
  random?: () => number
  ttlMs?: number
  maxAttempts?: number
}

const DEFAULT_TTL_MS = 5 * 60_000
const DEFAULT_MAX_ATTEMPTS = 3

function createOpaqueId(prefix: string): string {
  return createPrefixedId(prefix, '_')
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    const current = copy[index]
    const swap = copy[swapIndex]
    if (current === undefined || swap === undefined) continue
    copy[index] = swap
    copy[swapIndex] = current
  }
  return copy
}

function pickOne<T>(items: readonly T[], random: () => number): T {
  const index = Math.floor(random() * items.length)
  const picked = items[Math.min(Math.max(index, 0), items.length - 1)]
  if (picked === undefined) {
    throw new CaptchaPoolError('INSUFFICIENT_IMAGES', '题库中没有可用条目')
  }
  return picked
}

export class ManifestChallengeService implements ChallengeService {
  private readonly records = new Map<string, ChallengeRecord>()
  private readonly staticManifest?: CaptchaManifest
  private readonly hasCustomLoader: boolean
  private readonly manifestLoader: () => Promise<CaptchaManifest>
  private readonly now: () => number
  private readonly random: () => number
  private readonly ttlMs: number
  private readonly maxAttempts: number
  private cachedManifest: CaptchaManifest | null = null
  private inFlightManifest: Promise<CaptchaManifest> | null = null

  constructor(options: ManifestChallengeServiceOptions = {}) {
    this.staticManifest = options.manifest ? parseCaptchaManifest(options.manifest) : undefined
    this.hasCustomLoader = options.loadManifest !== undefined
    this.manifestLoader = options.loadManifest ?? (() => loadCaptchaManifest())
    this.now = options.now ?? (() => Date.now())
    this.random = options.random ?? Math.random
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS
  }

  private readonly nextRandom = (): number => {
    const value = this.random()
    if (!Number.isFinite(value)) return 0.5
    return Math.min(Math.max(value, 0), 0.999999)
  }

  private async resolveManifest(): Promise<CaptchaManifest> {
    if (this.staticManifest) return this.staticManifest
    const shouldCache = !this.hasCustomLoader && !import.meta.env.DEV
    if (shouldCache && this.cachedManifest) return this.cachedManifest
    if (this.inFlightManifest) return this.inFlightManifest
    const request = this.manifestLoader()
      .then((manifest) => {
        if (shouldCache) {
          this.cachedManifest = manifest
        }
        return manifest
      })
      .finally(() => {
        if (this.inFlightManifest === request) {
          this.inFlightManifest = null
        }
      })
    this.inFlightManifest = request
    return request
  }

  //清理已过期或已使用的历史题目记录，防止长时间会话下 Map 无限增长
  private pruneExpiredRecords(currentNow: number): void {
    for (const [id, record] of this.records.entries()) {
      if (record.used || currentNow > record.expiresAt) {
        this.records.delete(id)
      }
    }
  }

  async createChallenge(purpose: ChallengePurpose): Promise<CaptchaChallenge> {
    const manifest = await this.resolveManifest()
    this.pruneExpiredRecords(this.now())

    //按 value 分组，过滤出至少有 1 张图的有效分类
    const byValue = new Map<string, CaptchaManifestItem[]>()
    for (const item of manifest.items) {
      const bucket = byValue.get(item.value)
      if (bucket) bucket.push(item)
      else byValue.set(item.value, [item])
    }

    const availableValues = [...byValue.keys()].filter((value) => {
      const targetCount = byValue.get(value)?.length ?? 0
      const otherCount = manifest.items.length - targetCount
      return targetCount >= 1 && otherCount >= 1
    })

    if (availableValues.length < 2 || manifest.items.length < CAPTCHA_GRID_SIZE) {
      throw new CaptchaPoolError('INSUFFICIENT_IMAGES', '题库图片不足，无法组成 3×3 题目')
    }

    const targetValue = pickOne(availableValues, this.nextRandom)
    const targetItems = shuffle(byValue.get(targetValue) ?? [], this.nextRandom)
    const otherValues = shuffle(
      availableValues.filter((value) => value !== targetValue),
      this.nextRandom,
    )
    const otherTotalCount = manifest.items.length - targetItems.length

    //在严格不重复的前提下计算正确答案张数（优先 3 或 4 张，按可用数量动态钳制）
    const minCorrect = Math.max(1, CAPTCHA_GRID_SIZE - otherTotalCount)
    const maxCorrect = Math.min(targetItems.length, CAPTCHA_GRID_SIZE - 1)
    if (minCorrect > maxCorrect) {
      throw new CaptchaPoolError('INSUFFICIENT_IMAGES', '题库分类分布不足，无法组成无重复九宫格')
    }

    const preferredCorrect = this.nextRandom() < 0.5 ? 3 : 4
    const correctCount = Math.min(Math.max(preferredCorrect, minCorrect), maxCorrect)
    const distractorNeeded = CAPTCHA_GRID_SIZE - correctCount

    //先从每个干扰分类各取 1 张，保证九宫格干扰图多样性，再从剩余干扰图补齐
    const pickedTargets = targetItems.slice(0, correctCount)
    const pickedDistractors: CaptchaManifestItem[] = []
    const leftoverDistractors: CaptchaManifestItem[] = []

    for (const value of otherValues) {
      const pool = shuffle(byValue.get(value) ?? [], this.nextRandom)
      const first = pool[0]
      if (first && pickedDistractors.length < distractorNeeded) {
        pickedDistractors.push(first)
        leftoverDistractors.push(...pool.slice(1))
      } else {
        leftoverDistractors.push(...pool)
      }
    }

    if (pickedDistractors.length < distractorNeeded) {
      const remaining = shuffle(leftoverDistractors, this.nextRandom)
      pickedDistractors.push(...remaining.slice(0, distractorNeeded - pickedDistractors.length))
    }

    const selectedItems = shuffle([...pickedTargets, ...pickedDistractors], this.nextRandom)
    const tiles: ChallengeRecordTile[] = selectedItems.map((item, index) => ({
      id: createOpaqueId('tile'),
      itemKey: item.key,
      value: item.value,
      src: item.src,
      alt: `验证图片 ${index + 1}`,
    }))

    //直接按 value 匹配生成正确答案集合（key/value 校验核心）
    const answerIds = new Set(
      tiles.filter((tile) => tile.value === targetValue).map((tile) => tile.id),
    )

    const targetLabel = manifest.categories[targetValue]?.label ?? targetValue
    const createdAt = this.now()
    const record: ChallengeRecord = {
      id: createOpaqueId('challenge'),
      purpose,
      targetValue,
      prompt: `请选择所有「${targetLabel}」的图片`,
      tiles,
      answerIds,
      createdAt,
      expiresAt: createdAt + this.ttlMs,
      attempts: 0,
      maxAttempts: this.maxAttempts,
      used: false,
    }

    this.records.set(record.id, record)

    return {
      id: record.id,
      prompt: record.prompt,
      tiles: record.tiles.map(({ id, src, alt }) => ({ id, src, alt })),
      expiresAt: record.expiresAt,
    }
  }

  async verify(
    selection: ChallengeSelection,
    expectedPurpose?: ChallengePurpose,
  ): Promise<ChallengeResult> {
    const record = this.records.get(selection.challengeId)
    if (!record || record.used) {
      return { ok: false, reason: 'invalid' }
    }
    if (expectedPurpose && record.purpose !== expectedPurpose) {
      return { ok: false, reason: 'invalid' }
    }
    if (this.now() > record.expiresAt) {
      return { ok: false, reason: 'expired' }
    }
    if (record.attempts >= record.maxAttempts) {
      return { ok: false, reason: 'rate-limited' }
    }

    const selected = new Set(selection.selectedTileIds)
    const exactMatch =
      selected.size === record.answerIds.size &&
      [...record.answerIds].every((id) => selected.has(id))

    if (!exactMatch) {
      record.attempts += 1
      return {
        ok: false,
        reason: record.attempts >= record.maxAttempts ? 'rate-limited' : 'invalid',
      }
    }

    //验证通过立即标记为已使用，防止并发调用 verify + consume 产生 TOCTOU 重复签发 ticket
    record.used = true
    return { ok: true }
  }

  async consume(challengeId: string): Promise<void> {
    this.records.delete(challengeId)
  }

  getDebugAnswer(challengeId: string): string[] {
    return [...(this.records.get(challengeId)?.answerIds ?? [])]
  }

  expireChallenge(challengeId: string): void {
    const record = this.records.get(challengeId)
    if (record) {
      record.expiresAt = this.now() - 1
    }
  }

  reset(): void {
    this.records.clear()
    this.cachedManifest = null
  }
}
