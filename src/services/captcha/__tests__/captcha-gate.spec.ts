//人机验证门控服务测试：localStorage 持久化、防退出/换邮箱绕过、一次性 ticket 绑定与 3 次选错 30 秒限流

import { beforeEach, describe, expect, it } from 'vitest'

import {
  CaptchaGateService,
  ManifestChallengeService,
  type CaptchaManifest,
} from '@/services/captcha'

const SAMPLE_MANIFEST: CaptchaManifest = {
  version: 1,
  categories: {
    a: { label: '类别 A' },
    b: { label: '类别 B' },
  },
  items: [
    { key: 'a1', src: '/captcha/a1.png', value: 'a' },
    { key: 'a2', src: '/captcha/a2.png', value: 'a' },
    { key: 'a3', src: '/captcha/a3.png', value: 'a' },
    { key: 'a4', src: '/captcha/a4.png', value: 'a' },
    { key: 'b1', src: '/captcha/b1.png', value: 'b' },
    { key: 'b2', src: '/captcha/b2.png', value: 'b' },
    { key: 'b3', src: '/captcha/b3.png', value: 'b' },
    { key: 'b4', src: '/captcha/b4.png', value: 'b' },
    { key: 'b5', src: '/captcha/b5.png', value: 'b' },
  ],
}

describe('CaptchaGateService', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('persists failures in localStorage and blocks bypass via tab close or switching email', () => {
    let now = 10_000
    const challengeService = new ManifestChallengeService({ manifest: SAMPLE_MANIFEST, now: () => now })
    const gate = new CaptchaGateService({
      challengeService,
      now: () => now,
    })

    expect(gate.isLoginChallengeRequired('Alice@Example.com')).toBe(false)
    expect(gate.recordLoginFailure('Alice@Example.com')).toBe(1)
    expect(gate.isLoginChallengeRequired('alice@example.com')).toBe(false)
    expect(gate.recordLoginFailure('  alice@example.com ')).toBe(2)
    expect(gate.isLoginChallengeRequired('alice@example.com')).toBe(true)
    //切换邮箱也无法绕过已触发的客户端验证门控
    expect(gate.isLoginChallengeRequired('demo@photstatt.local')).toBe(true)

    //模拟关闭页面/重开标签页后新建门控实例读取 localStorage
    const reopenedGate = new CaptchaGateService({
      challengeService,
      now: () => now,
    })
    expect(reopenedGate.isLoginChallengeRequired('alice@example.com')).toBe(true)
    expect(reopenedGate.isLoginChallengeRequired('demo@photstatt.local')).toBe(true)

    reopenedGate.clearLoginFailures('alice@example.com')
    expect(reopenedGate.isLoginChallengeRequired('alice@example.com')).toBe(false)
    expect(reopenedGate.isLoginChallengeRequired('demo@photstatt.local')).toBe(false)

    //超过 15 分钟窗口后自动过期
    reopenedGate.recordLoginFailure('bob@example.com')
    reopenedGate.recordLoginFailure('bob@example.com')
    now += 15 * 60_000 + 1
    expect(reopenedGate.isLoginChallengeRequired('bob@example.com')).toBe(false)
  })

  it('issues one-time tickets strictly bound to purpose and email', async () => {
    let now = 50_000
    const challengeService = new ManifestChallengeService({ manifest: SAMPLE_MANIFEST, now: () => now })
    const gate = new CaptchaGateService({
      challengeService,
      now: () => now,
    })

    const challenge = await challengeService.createChallenge('login')
    const answers = challengeService.getDebugAnswer(challenge.id)

    const result = await gate.verifyChallenge(
      { challengeId: challenge.id, selectedTileIds: answers },
      { purpose: 'login', email: 'Alice@Example.com' },
    )
    expect(result.ok).toBe(true)
    expect(result.ticket).toBeTruthy()

    expect(gate.consumeTicket(result.ticket, 'login', 'other@example.com')).toBe(false)
    expect(gate.consumeTicket(result.ticket, 'register', 'alice@example.com')).toBe(false)

    expect(gate.consumeTicket(result.ticket, 'login', 'alice@example.com')).toBe(true)
    expect(gate.consumeTicket(result.ticket, 'login', 'alice@example.com')).toBe(false)

    const c2 = await challengeService.createChallenge('register')
    const r2 = await gate.verifyChallenge(
      { challengeId: c2.id, selectedTileIds: challengeService.getDebugAnswer(c2.id) },
      { purpose: 'register', email: 'alice@example.com' },
    )
    now += 5 * 60_000 + 1
    expect(gate.consumeTicket(r2.ticket, 'register', 'alice@example.com')).toBe(false)
  })

  it('persists 30s rate-limit across reloads and supports manual reset', async () => {
    let now = 100_000
    const challengeService = new ManifestChallengeService({ manifest: SAMPLE_MANIFEST, now: () => now })
    const gate = new CaptchaGateService({
      challengeService,
      now: () => now,
    })

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const ch = await challengeService.createChallenge('login')
      const res = await gate.verifyChallenge(
        { challengeId: ch.id, selectedTileIds: [] },
        { purpose: 'login', email: 'alice@example.com' },
      )
      expect(res.ok).toBe(false)
      expect(res.reason).toBe('invalid')
    }

    const ch3 = await challengeService.createChallenge('login')
    const res3 = await gate.verifyChallenge(
      { challengeId: ch3.id, selectedTileIds: [] },
      { purpose: 'login', email: 'alice@example.com' },
    )
    expect(res3.ok).toBe(false)
    expect(res3.reason).toBe('rate-limited')

    //模拟刷新/重开页面后 30 秒锁依然生效且换邮箱也无法绕过
    const reopenedGate = new CaptchaGateService({
      challengeService,
      now: () => now,
    })
    expect(reopenedGate.getRateLimitRemainingMs('login', 'alice@example.com')).toBe(30_000)
    expect(reopenedGate.getRateLimitRemainingMs('login', 'other@example.com')).toBe(30_000)

    reopenedGate.resetRateLimit('login', 'alice@example.com')
    expect(reopenedGate.getRateLimitRemainingMs('login', 'alice@example.com')).toBe(0)

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const ch = await challengeService.createChallenge('login')
      await reopenedGate.verifyChallenge(
        { challengeId: ch.id, selectedTileIds: [] },
        { purpose: 'login', email: 'alice@example.com' },
      )
    }
    now += 30_001
    expect(reopenedGate.getRateLimitRemainingMs('login', 'alice@example.com')).toBe(0)
  })

  it('retains in-memory failures and locks when localStorage.setItem throws, and rejects cross-purpose challenge reuse', async () => {
    const now = 200_000
    const challengeService = new ManifestChallengeService({ manifest: SAMPLE_MANIFEST, now: () => now })
    const readOnlyStorage: Storage = {
      length: 0,
      clear() {},
      getItem() {
        return null
      },
      key() {
        return null
      },
      removeItem() {},
      setItem() {
        throw new Error('QuotaExceededError')
      },
    }

    const gate = new CaptchaGateService({
      challengeService,
      storage: readOnlyStorage,
      now: () => now,
    })

    gate.recordLoginFailure('alice@example.com')
    gate.recordLoginFailure('alice@example.com')
    expect(gate.isLoginChallengeRequired('alice@example.com')).toBe(true)

    //为 login 签发的题目不能在 register 场景下通过校验
    const loginChallenge = await challengeService.createChallenge('login')
    const answers = challengeService.getDebugAnswer(loginChallenge.id)
    const crossPurpose = await gate.verifyChallenge(
      { challengeId: loginChallenge.id, selectedTileIds: answers },
      { purpose: 'register', email: 'alice@example.com' },
    )
    expect(crossPurpose.ok).toBe(false)
    expect(crossPurpose.reason).toBe('invalid')
  })
})
