//人机验证服务统一出口与默认实例
//二期替换为后端 HTTP 实现时，只需在此处切换默认导出实例。

import { CaptchaGateService } from './captcha-gate'
import { ManifestChallengeService } from './manifest-challenge-service'

export * from './types'
export * from './manifest-loader'
export * from './manifest-challenge-service'
export * from './captcha-gate'

//全局共享的默认发题服务与门控实例
export const captchaChallengeService = new ManifestChallengeService()
export const captchaGateService = new CaptchaGateService({
  challengeService: captchaChallengeService,
})
