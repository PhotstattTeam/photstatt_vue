//友情链接站点实体与展示状态类型定义
//二期接口改造可复用本文件类型。

//定义友链展示状态常量
export const FRIEND_LINK_STATES = ['active', 'placeholder'] as const

//推导友链状态联合类型
export type FriendLinkState = (typeof FRIEND_LINK_STATES)[number]

//定义单条友情链接配置结构
export interface FriendLinkItem {
  id: string
  name: string
  description: string
  href?: string
  avatar?: string
  pinned?: boolean
  disabled?: boolean
}
//href 为外链地址，avatar 为可选站点图标，pinned 用于置顶展示
