//动态 key/value 图像验证发题与判题服务测试

import { describe, expect, it } from 'vitest'

import { ManifestChallengeService, type CaptchaManifest } from '@/services/captcha'

function createSampleManifest(): CaptchaManifest {
  return {
    version: 1,
    categories: {
      stripes: { label: '斜纹条纹' },
      rings: { label: '同心圆环' },
      diamond: { label: '菱形图案' },
      cross: { label: '十字图案' },
    },
    items: [
      { key: 't1', src: '/captcha/tile-01.png', value: 'stripes' },
      { key: 't2', src: '/captcha/tile-02.png', value: 'stripes' },
      { key: 't3', src: '/captcha/tile-03.png', value: 'stripes' },
      { key: 't4', src: '/captcha/tile-04.png', value: 'stripes' },
      { key: 't5', src: '/captcha/tile-05.png', value: 'rings' },
      { key: 't6', src: '/captcha/tile-06.png', value: 'rings' },
      { key: 't7', src: '/captcha/tile-07.png', value: 'rings' },
      { key: 't8', src: '/captcha/tile-08.png', value: 'rings' },
      { key: 't9', src: '/captcha/tile-09.png', value: 'diamond' },
      { key: 't10', src: '/captcha/tile-10.png', value: 'diamond' },
      { key: 't11', src: '/captcha/tile-11.png', value: 'diamond' },
      { key: 't12', src: '/captcha/tile-12.png', value: 'diamond' },
      { key: 't13', src: '/captcha/tile-13.png', value: 'cross' },
      { key: 't14', src: '/captcha/tile-14.png', value: 'cross' },
      { key: 't15', src: '/captcha/tile-15.png', value: 'cross' },
      { key: 't16', src: '/captcha/tile-16.png', value: 'cross' },
    ],
  }
}

describe('ManifestChallengeService', () => {
  it('generates 9 unique opaque tiles with 3-4 matching answers and hides value metadata', async () => {
    let seed = 0.25
    const service = new ManifestChallengeService({
      manifest: createSampleManifest(),
      random: () => {
        seed = (seed + 0.17) % 1
        return seed
      },
    })

    const challenge = await service.createChallenge('login')
    expect(challenge.tiles).toHaveLength(9)

    const uniqueSrcs = new Set(challenge.tiles.map((t) => t.src))
    expect(uniqueSrcs.size).toBe(9)

    for (const tile of challenge.tiles) {
      expect(Object.keys(tile).sort()).toEqual(['alt', 'id', 'src'])
      expect(tile.alt).toMatch(/^验证图片 \d+$/)
    }

    const answers = service.getDebugAnswer(challenge.id)
    expect(answers.length).toBeGreaterThanOrEqual(3)
    expect(answers.length).toBeLessThanOrEqual(4)
  })

  it('gracefully scales correct count without duplicating tiles when a category has fewer than 3 images', async () => {
    const smallCatManifest: CaptchaManifest = {
      version: 1,
      categories: {
        rare: { label: '稀有图' },
        common: { label: '常规图' },
      },
      items: [
        { key: 'r1', src: '/captcha/r1.png', value: 'rare' },
        { key: 'r2', src: '/captcha/r2.png', value: 'rare' },
        { key: 'c1', src: '/captcha/c1.png', value: 'common' },
        { key: 'c2', src: '/captcha/c2.png', value: 'common' },
        { key: 'c3', src: '/captcha/c3.png', value: 'common' },
        { key: 'c4', src: '/captcha/c4.png', value: 'common' },
        { key: 'c5', src: '/captcha/c5.png', value: 'common' },
        { key: 'c6', src: '/captcha/c6.png', value: 'common' },
        { key: 'c7', src: '/captcha/c7.png', value: 'common' },
      ],
    }

    const service = new ManifestChallengeService({
      manifest: smallCatManifest,
      random: () => 0.0, // picks first category 'rare'
    })

    const challenge = await service.createChallenge('register')
    expect(challenge.tiles).toHaveLength(9)
    expect(new Set(challenge.tiles.map((t) => t.src)).size).toBe(9)
    expect(service.getDebugAnswer(challenge.id)).toHaveLength(2)
  })

  it('verifies exact selection, rejects partial/extra/expired/consumed, and rate-limits after 3 failures', async () => {
    let now = 1_000_000
    const service = new ManifestChallengeService({
      manifest: createSampleManifest(),
      now: () => now,
      ttlMs: 60_000,
    })

    const challenge = await service.createChallenge('login')
    const answers = service.getDebugAnswer(challenge.id)
    const wrongTile = challenge.tiles.find((t) => !answers.includes(t.id))!

    // partial selection fails
    expect(
      await service.verify({ challengeId: challenge.id, selectedTileIds: answers.slice(0, 1) }),
    ).toEqual({ ok: false, reason: 'invalid' })

    // extra wrong selection fails
    expect(
      await service.verify({
        challengeId: challenge.id,
        selectedTileIds: [...answers, wrongTile.id],
      }),
    ).toEqual({ ok: false, reason: 'invalid' })

    // exact match succeeds
    expect(await service.verify({ challengeId: challenge.id, selectedTileIds: answers })).toEqual({
      ok: true,
    })

    // replay after consume fails
    await service.consume(challenge.id)
    expect(await service.verify({ challengeId: challenge.id, selectedTileIds: answers })).toEqual({
      ok: false,
      reason: 'invalid',
    })

    // expiration check
    const expiring = await service.createChallenge('login')
    now += 61_000
    expect(
      await service.verify({
        challengeId: expiring.id,
        selectedTileIds: service.getDebugAnswer(expiring.id),
      }),
    ).toEqual({ ok: false, reason: 'expired' })

    // 3rd wrong attempt triggers rate-limited
    const thirdFail = await service.createChallenge('login')
    expect(await service.verify({ challengeId: thirdFail.id, selectedTileIds: [] })).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(await service.verify({ challengeId: thirdFail.id, selectedTileIds: [] })).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(await service.verify({ challengeId: thirdFail.id, selectedTileIds: [] })).toEqual({
      ok: false,
      reason: 'rate-limited',
    })
  })
})
