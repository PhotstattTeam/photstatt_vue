//useCaptchaChallenge 取消竞态、错误提示隔离与重置限流重入单元测试

import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CaptchaGateService,
  CaptchaPoolError,
  type CaptchaChallenge,
  type ChallengeService,
} from '@/services/captcha'
import { getCaptchaFailureNotice, useCaptchaChallenge } from '../use-captcha-challenge'

function createChallengeFixture(id: string): CaptchaChallenge {
  return {
    id,
    prompt: '请选择所有「斜纹」的图片',
    expiresAt: Date.now() + 60_000,
    tiles: [
      { id: `${id}-t1`, src: '/a.png', alt: '图 1' },
      { id: `${id}-t2`, src: '/b.png', alt: '图 2' },
    ],
  }
}

function mountComposable(challengeService: ChallengeService, gateService: CaptchaGateService) {
  let api!: ReturnType<typeof useCaptchaChallenge>
  const Host = defineComponent({
    setup() {
      api = useCaptchaChallenge({
        purpose: 'login',
        challengeService,
        gateService,
      })
      return () => null
    },
  })
  const wrapper = mount(Host)
  return { api, wrapper }
}

describe('useCaptchaChallenge', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns cancelled without false toast if sheet closes while replacement challenge is loading', async () => {
    let callIndex = 0
    let resolveSecondChallenge!: (challenge: CaptchaChallenge) => void
    const challengeService: ChallengeService = {
      createChallenge: () => {
        callIndex += 1
        if (callIndex === 1) {
          return Promise.resolve(createChallengeFixture('c1'))
        }
        return new Promise<CaptchaChallenge>((resolve) => {
          resolveSecondChallenge = resolve
        })
      },
      verify: async () => ({ ok: false, reason: 'invalid' }),
      consume: async () => {},
    }
    const gateService = new CaptchaGateService({ challengeService, storage: null })
    const { api, wrapper } = mountComposable(challengeService, gateService)

    await api.openFor('alice@example.com')
    api.replaceSelection(['c1-t1'])

    const verifyPromise = api.verify()
    await Promise.resolve()
    await Promise.resolve()

    //verifyChallenge 已完成、verifying 应已解锁，此时用户点击取消关闭弹窗
    expect(api.verifying.value).toBe(false)
    api.closeSheet()
    expect(api.sheetOpen.value).toBe(false)
    expect(api.challenge.value).toBeNull()

    resolveSecondChallenge(createChallengeFixture('c2'))
    const result = await verifyPromise
    expect(result).toEqual({ ok: false, reason: 'cancelled' })
    expect(getCaptchaFailureNotice(result, false)).toBeNull()
    wrapper.unmount()
  })

  it('returns unavailable when replacement load fails after invalid attempt and returns false when resetRateLimit fails', async () => {
    let createCalls = 0
    const challengeService: ChallengeService = {
      createChallenge: async () => {
        createCalls += 1
        if (createCalls === 1) return createChallengeFixture('c1')
        throw new CaptchaPoolError('MANIFEST_LOAD_FAILED', '题库拉取失败')
      },
      verify: async () => ({ ok: false, reason: 'invalid' }),
      consume: async () => {},
    }
    const gateService = new CaptchaGateService({ challengeService, storage: null })
    const { api, wrapper } = mountComposable(challengeService, gateService)

    await api.openFor('alice@example.com')
    api.replaceSelection(['c1-t1'])

    const verifyResult = await api.verify()
    expect(verifyResult).toEqual({ ok: false, reason: 'unavailable' })

    const resetOk = await api.resetRateLimit()
    expect(resetOk).toBe(false)
    wrapper.unmount()
  })
})
