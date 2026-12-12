//导航页面分类、链接与分组类型定义
//二期接口改造可复用本文件类型。

import type { SystemRole } from '@/types/Account'

//定义导航链接展示类型常量
export const NAVIGATION_LINK_KINDS = ['internal', 'external', 'placeholder'] as const

//推导导航链接类型联合
export type NavigationLinkKind = (typeof NAVIGATION_LINK_KINDS)[number]

//定义导航链接中文类型标签
export const NAVIGATION_LINK_KIND_LABELS: Record<NavigationLinkKind, string> = {
  internal: '站内页面',
  external: '外部链接',
  placeholder: '筹备中',
}

//定义导航标签语义色类型
export type NavigationBadgeType = 'default' | 'info' | 'success' | 'warning'

//定义单个导航分类配置结构
export interface NavigationCategory {
  id: string
  label: string
  description: string
  order: number
}

//定义单条导航链接配置结构
export interface NavigationLinkItem {
  id: string
  title: string
  description: string
  categoryId: string
  to?: string
  href?: string
  external?: boolean
  badge?: string
  badgeType?: NavigationBadgeType
  keywords?: readonly string[]
  roles?: readonly SystemRole[]
  pinned?: boolean
  disabled?: boolean
}
//to 用于站内路由，href 用于外链，均留空时自动降级为筹备中占位卡片

//定义按分类聚合后的展示分组结构
export interface NavigationGroup {
  category: NavigationCategory
  links: NavigationLinkItem[]
}

//定义导航页检索筛选条件
export interface NavigationFilterCriteria {
  keyword?: string
  categoryId?: string | null
}

//定义导航入口数量统计结构
export interface NavigationStats {
  totalCount: number
  internalCount: number
  externalCount: number
  placeholderCount: number
}
