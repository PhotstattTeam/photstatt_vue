//人机验证领域类型与服务契约（MVP 本地演示，二期替换为后端 HTTP 实现）
//UI 组件与 composable 仅依赖本文件声明的接口，切换后端实现时无需改动调用方。

//验证场景标识
export type ChallengePurpose = 'login' | 'register' | 'password_reset'

//清单中单个分类的定义（value 为任意自定义字符串键）
export interface CaptchaCategoryConfig {
  label: string
}

//清单中单张验证图片的 key/value 定义
export interface CaptchaManifestItem {
  key: string
  src: string
  value: string
}

//public/captcha/manifest.json 的标准结构
export interface CaptchaManifest {
  version: number
  categories: Record<string, CaptchaCategoryConfig>
  items: CaptchaManifestItem[]
}

//暴露给 UI 组件的单格图片对象（不含 key/value，防止组件层接触答案）
export interface CaptchaTile {
  id: string
  src: string
  alt: string
}

//暴露给 UI 组件的公开题目结构
export interface CaptchaChallenge {
  id: string
  prompt: string
  tiles: CaptchaTile[]
  expiresAt: number
}

//用户提交的选择结果
export interface ChallengeSelection {
  challengeId: string
  selectedTileIds: string[]
}

//判题失败原因枚举
export type ChallengeFailureReason =
  | 'invalid'
  | 'expired'
  | 'rate-limited'
  | 'unavailable'
  | 'cancelled'

//底层发题/判题服务的返回结果
export interface ChallengeResult {
  ok: boolean
  reason?: ChallengeFailureReason
}

//验证门控层返回结果（通过后签发一次性 ticket）
export interface ChallengeVerificationResult extends ChallengeResult {
  ticket?: string
  retryAfterMs?: number
}

//题库加载或结构校验错误码
export type CaptchaPoolErrorCode =
  | 'MANIFEST_LOAD_FAILED'
  | 'MANIFEST_INVALID'
  | 'INSUFFICIENT_IMAGES'

//题库异常类，供页面显示明确的中文提示
export class CaptchaPoolError extends Error {
  readonly code: CaptchaPoolErrorCode

  constructor(code: CaptchaPoolErrorCode, message: string) {
    super(message)
    this.name = 'CaptchaPoolError'
    this.code = code
  }
}

//发题与判题服务接口（二期换为 HttpChallengeService 时组件与页面不改）
export interface ChallengeService {
  createChallenge(purpose: ChallengePurpose): Promise<CaptchaChallenge>
  verify(selection: ChallengeSelection, expectedPurpose?: ChallengePurpose): Promise<ChallengeResult>
  consume(challengeId: string): Promise<void>
  getDebugAnswer?(challengeId: string): string[]
}
