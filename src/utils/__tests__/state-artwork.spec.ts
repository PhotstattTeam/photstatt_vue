//六态人物插画地址编码与映射单元测试
//二期新增状态插画时同步补充用例断言。

import { describe, expect, it } from 'vitest'

import {
  getStateArtwork,
  resolveStateArtworkUrl,
  STATE_ARTWORK_KEYS,
  STATE_ARTWORKS,
} from '../state-artwork'

//验证全部六态透明底 PNG 映射与路径解析
describe('state-artwork', () => {
  it('registers the six active transparent PNG assets without gone', () => {
    expect(STATE_ARTWORK_KEYS).toHaveLength(6)
    expect(STATE_ARTWORK_KEYS).not.toContain('gone')

    for (const key of STATE_ARTWORK_KEYS) {
      const item = STATE_ARTWORKS[key]
      expect(item.filename).toMatch(/\.webp$/)
      expect(item.defaultTitle.length).toBeGreaterThan(0)
      expect(item.defaultDescription.length).toBeGreaterThan(0)
    }

    expect(STATE_ARTWORKS.access.filename).toBe('Access-ren.webp')
    expect(STATE_ARTWORKS.access.httpStatus).toBe(200)
    expect(STATE_ARTWORKS.illegal_action.filename).toBe('illegalAction-ren.webp')
  })

  it('resolves WebP artwork urls and respects custom base urls', () => {
    expect(resolveStateArtworkUrl('access', '/')).toBe('/state/Access-ren.webp')
    expect(resolveStateArtworkUrl('illegal_action', '/')).toBe('/state/illegalAction-ren.webp')
    expect(resolveStateArtworkUrl('not_found', '/')).toBe('/state/NotFound-ren.webp')
    expect(resolveStateArtworkUrl('internal_server_error', '/app')).toBe(
      '/app/state/InternalServerError-ren.webp',
    )

    const resolved = getStateArtwork('too_many_requests', '/sub/')
    expect(resolved.httpStatus).toBe(429)
    expect(resolved.src).toBe('/sub/state/TooManyRequests-ren.webp')
    expect(resolved.tone).toBe('warning')
  })
})
