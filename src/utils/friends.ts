//友情链接地址安全校验与排序纯函数
//二期接口改造可继续复用本文件工具函数。

import type { FriendLinkItem, FriendLinkState } from '@/types/Friends'

//校验友链地址协议是否为安全外链
export function isSafeFriendHref(raw?: string): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  return /^https?:\/\//i.test(trimmed)
}
//仅放行 http 与 https 协议，拦截 javascript 等危险外链

//校验友链图标地址是否安全可用
export function isSafeFriendAvatar(raw?: string): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true
  return /^(?:https?:\/\/|data:image\/)/i.test(trimmed)
}
//支持站点根路径、外链图片与图片 data URL，防止脚本协议注入

//解析单条友链的展示状态
export function resolveFriendLinkState(item: FriendLinkItem): FriendLinkState {
  if (item.disabled) return 'placeholder'
  return isSafeFriendHref(item.href) ? 'active' : 'placeholder'
}
//未填外链、协议非法或设为禁用时自动降级为不可点击占位卡

//按置顶优先顺序稳定排列友链
export function sortFriendLinks(links: readonly FriendLinkItem[]): FriendLinkItem[] {
  return [...links].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
}
//先拷贝再排序避免改动原数组，同级项严格保留配置文件声明顺序
