//友情链接地址安全校验与排序纯函数
//二期接口改造可继续复用本文件工具函数。

import type { FriendLinkItem, FriendLinkState } from '@/types/Friends'
import { sortPinnedFirst } from '@/utils/storage'
import { isSafeHttpUrl, isSafeRasterDataImageUrl, isSafeRootRelativePath } from '@/utils/url'

//校验友链地址协议是否为安全外链
export function isSafeFriendHref(raw?: string): boolean {
  return isSafeHttpUrl(raw)
}
//仅放行具备非空主机名的 http 与 https 协议，拦截 javascript、空主机名等非法外链

//校验友链图标地址是否安全可用
export function isSafeFriendAvatar(raw?: string): boolean {
  return (
    isSafeRootRelativePath(raw) || isSafeHttpUrl(raw) || isSafeRasterDataImageUrl(raw)
  )
}
//支持站点根路径、外链图片与位图 Base64 data URL，拒绝 SVG data URL 与协议相对路径

//解析单条友链的展示状态
export function resolveFriendLinkState(item: FriendLinkItem): FriendLinkState {
  if (item.disabled) return 'placeholder'
  return isSafeFriendHref(item.href) ? 'active' : 'placeholder'
}
//未填外链、协议非法或设为禁用时自动降级为不可点击占位卡

//按置顶优先顺序稳定排列友链
export function sortFriendLinks(links: readonly FriendLinkItem[]): FriendLinkItem[] {
  return sortPinnedFirst(links)
}
//先拷贝再排序避免改动原数组，同级项严格保留配置文件声明顺序
