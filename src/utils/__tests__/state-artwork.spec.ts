//七态人物插画地址编码与映射单元测试

import { describe, expect, it } from 'vitest'

import {
  getStateArtwork,
  resolveStateArtworkUrl,
  STATE_ARTWORK_KEYS,
  STATE_ARTWORKS,
} from '../state-artwork'

//验证全部七态映射与含空格文件名编码
describe('state-artwork', () => {
  it('registers all seven public/state character assets with complete metadata', () => {
    expect(STATE_ARTWORK_KEYS).toHaveLength(7)

    for (const key of STATE_ARTWORK_KEYS) {
      const item = STATE_ARTWORKS[key]
      expect(item.filename).toMatch(/\.jpg$/)
      expect(item.defaultTitle.length).toBeGreaterThan(0)
      expect(item.defaultDescription.length).toBeGreaterThan(0)
    }
  })

  it('encodes filename spaces and respects custom base urls', () => {
    expect(resolveStateArtworkUrl('not_found', '/')).toBe('/state/NotFound-ren%20.jpg')
    expect(resolveStateArtworkUrl('internal_server_error', '/app')).toBe(
      '/app/state/InternalServerError-ren.jpg',
    )

    const resolved = getStateArtwork('too_many_requests', '/sub/')
    expect(resolved.httpStatus).toBe(429)
    expect(resolved.src).toBe('/sub/state/TooManyRequests-ren.jpg')
    expect(resolved.tone).toBe('warning')
  })
})
