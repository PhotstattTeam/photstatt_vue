//友情链接地址校验与排序纯函数单元测试
//二期接口改造后保留本组纯函数校验用例。

import { describe, expect, it } from 'vitest'

import type { FriendLinkItem } from '@/types/Friends'
import {
  isSafeFriendAvatar,
  isSafeFriendHref,
  resolveFriendLinkState,
  sortFriendLinks,
} from '../friends'

//构造测试用友链数据夹具
const SAMPLE_LINKS: FriendLinkItem[] = [
  {
    id: 'site-a',
    name: '站点 A',
    description: '示例友站 A',
    href: 'https://example-a.com/',
  },
  {
    id: 'site-b',
    name: '站点 B',
    description: '置顶友站 B',
    href: 'https://example-b.com/',
    pinned: true,
  },
  {
    id: 'site-c',
    name: '站点 C',
    description: '未填外链站点',
  },
]

//验证外链协议、图标地址校验与展示状态解析
describe('friend link validation and sorting', () => {
  it('validates safe external hrefs and avatar sources', () => {
    expect(isSafeFriendHref('https://example.com/')).toBe(true)
    expect(isSafeFriendHref('http://example.com')).toBe(true)
    expect(isSafeFriendHref('javascript:alert(1)')).toBe(false)
    expect(isSafeFriendHref('https://')).toBe(false)
    expect(isSafeFriendHref('/relative')).toBe(false)

    expect(isSafeFriendAvatar('https://example.com/logo.png')).toBe(true)
    expect(isSafeFriendAvatar('/friends/logo.png')).toBe(true)
    expect(isSafeFriendAvatar('data:image/png;base64,AAA')).toBe(true)
    expect(isSafeFriendAvatar('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
    expect(isSafeFriendAvatar('//evil.example/a.png')).toBe(false)
    expect(isSafeFriendAvatar('/\\evil.example/a.png')).toBe(false)
    expect(isSafeFriendAvatar('javascript:void(0)')).toBe(false)
  })

  it('resolves active and placeholder states cleanly', () => {
    expect(resolveFriendLinkState(SAMPLE_LINKS[0]!)).toBe('active')
    expect(resolveFriendLinkState(SAMPLE_LINKS[2]!)).toBe('placeholder')
    expect(resolveFriendLinkState({ ...SAMPLE_LINKS[0]!, disabled: true })).toBe('placeholder')
  })

  it('puts pinned friend links first while preserving declaration order', () => {
    expect(sortFriendLinks(SAMPLE_LINKS).map((item) => item.id)).toEqual([
      'site-b',
      'site-a',
      'site-c',
    ])
  })
})
