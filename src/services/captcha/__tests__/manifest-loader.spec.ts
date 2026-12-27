//人机验证静态图片清单加载与解析测试

import { describe, expect, it, vi } from 'vitest'

import {
  CaptchaPoolError,
  loadCaptchaManifest,
  parseCaptchaManifest,
  resolveCaptchaAssetUrl,
} from '@/services/captcha'

function createRawManifest() {
  return {
    version: 1,
    categories: {
      cat_a: { label: '分类 A' },
      cat_b: { label: '分类 B' },
    },
    items: [
      { key: 'a1', src: 'a1.png', value: 'cat_a' },
      { key: 'a2', src: 'a2.png', value: 'cat_a' },
      { key: 'a3', src: 'a3.png', value: 'cat_a' },
      { key: 'a4', src: 'a4.png', value: 'cat_a' },
      { key: 'b1', src: '/custom/b1.png', value: 'cat_b' },
      { key: 'b2', src: 'captcha/b2.png', value: 'cat_b' },
      { key: 'b3', src: './b3.png', value: 'cat_b' },
      { key: 'b4', src: 'b4.png', value: 'cat_b' },
      { key: 'b5', src: 'https://example.com/b5.png', value: 'cat_b' },
    ],
  }
}

describe('manifest-loader', () => {
  it('resolves relative, root-relative, and absolute asset URLs with baseUrl', () => {
    expect(resolveCaptchaAssetUrl('tile-01.png', '/')).toBe('/captcha/tile-01.png')
    expect(resolveCaptchaAssetUrl('./tile-01.png', '/app/')).toBe('/app/captcha/tile-01.png')
    expect(resolveCaptchaAssetUrl('/images/a.png', '/app/')).toBe('/app/images/a.png')
    expect(resolveCaptchaAssetUrl('captcha/tile-02.png', '/app')).toBe('/app/captcha/tile-02.png')
    expect(resolveCaptchaAssetUrl('https://cdn.example.com/1.png', '/app/')).toBe(
      'https://cdn.example.com/1.png',
    )
  })

  it('parses a valid manifest, coerces numeric values, and skips duplicates or unknown values', () => {
    const raw = createRawManifest()
    raw.items.push(
      { key: 'a1', src: 'dup.png', value: 'cat_a' },
      { key: 'x1', src: 'unknown.png', value: 'missing_cat' },
    )

    const parsed = parseCaptchaManifest(raw, '/sub/')
    expect(parsed.items).toHaveLength(9)
    expect(parsed.items[0]?.src).toBe('/sub/captcha/a1.png')
    expect(parsed.items[4]?.src).toBe('/sub/custom/b1.png')
    expect(parsed.items[8]?.src).toBe('https://example.com/b5.png')
  })

  it('throws INSUFFICIENT_IMAGES when total valid items < 9 or fewer than 2 categories', () => {
    const tooFew = {
      version: 1,
      categories: {
        cat_a: { label: '分类 A' },
        cat_b: { label: '分类 B' },
      },
      items: [
        { key: 'a1', src: 'a1.png', value: 'cat_a' },
        { key: 'b1', src: 'b1.png', value: 'cat_b' },
      ],
    }

    expect(() => parseCaptchaManifest(tooFew)).toThrowError(CaptchaPoolError)
    let caughtError: unknown
    try {
      parseCaptchaManifest(tooFew)
    } catch (error) {
      caughtError = error
    }
    expect(caughtError).toBeInstanceOf(CaptchaPoolError)
    expect((caughtError as CaptchaPoolError).code).toBe('INSUFFICIENT_IMAGES')
  })

  it('loads manifest via fetch and throws MANIFEST_LOAD_FAILED on HTTP error', async () => {
    const okFetch = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => createRawManifest(),
    } as Response)

    const manifest = await loadCaptchaManifest({ fetchFn: okFetch, baseUrl: '/' })
    expect(okFetch).toHaveBeenCalledWith('/captcha/manifest.json', { cache: 'no-cache' })
    expect(manifest.items).toHaveLength(9)

    const failFetch = vi.fn<typeof fetch>().mockResolvedValue({
      ok: false,
      status: 404,
    } as Response)

    await expect(loadCaptchaManifest({ fetchFn: failFetch })).rejects.toMatchObject({
      code: 'MANIFEST_LOAD_FAILED',
    })
  })

  it('rejects unsafe asset protocols, protocol-relative URLs, prototype category keys, and duplicate srcs', () => {
    expect(resolveCaptchaAssetUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe('')
    expect(resolveCaptchaAssetUrl('//evil.example.com/a.png', '/')).toBe('')
    expect(resolveCaptchaAssetUrl('..\\secret.png', '/')).toBe('')

    const raw = createRawManifest()
    raw.items.push(
      { key: 'proto-attack', src: 'p1.png', value: 'toString' },
      { key: 'dup-src', src: 'a1.png', value: 'cat_b' },
      { key: 'bad-svg', src: 'data:image/svg+xml;base64,PHN2Zz4=', value: 'cat_a' },
    )
    const parsed = parseCaptchaManifest(raw, '/')
    expect(parsed.items).toHaveLength(9)
    expect(parsed.items.some((item) => item.key === 'proto-attack')).toBe(false)
    expect(parsed.items.some((item) => item.key === 'dup-src')).toBe(false)
    expect(parsed.items.some((item) => item.key === 'bad-svg')).toBe(false)
  })
})
