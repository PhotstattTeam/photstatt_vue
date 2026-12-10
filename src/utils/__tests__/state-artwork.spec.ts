//七态人物插画地址编码与映射单元测试

import { describe, expect, it } from 'vitest'

import {
  getStateArtwork,
  resolveStateArtworkUrl,
  STATE_ARTWORK_KEYS,
  STATE_ARTWORKS,
} from '../state-artwork'

//验证全部七态透明底 PNG 映射与路径解析
describe('state-artwork', () => {
  it('registers all seven public/state transparent PNG assets with complete metadata', () => {
    expect(STATE_ARTWORK_KEYS).toHaveLength(7)

    for (const key of STATE_ARTWORK_KEYS) {
      const item = STATE_ARTWORKS[key]
      expect(item.filename).toMatch(/\.png$/)
      expect(item.defaultTitle.length).toBeGreaterThan(0)
      expect(item.defaultDescription.length).toBeGreaterThan(0)
    }
  })

  it('resolves PNG artwork urls and respects custom base urls', () => {
    expect(resolveStateArtworkUrl('not_found', '/')).toBe('/state/NotFound-ren.png')
    expect(resolveStateArtworkUrl('internal_server_error', '/app')).toBe(
      '/app/state/InternalServerError-ren.png',
    )

    const resolved = getStateArtwork('too_many_requests', '/sub/')
    expect(resolved.httpStatus).toBe(429)
    expect(resolved.src).toBe('/sub/state/TooManyRequests-ren.png')
    expect(resolved.tone).toBe('warning')
  })
})
