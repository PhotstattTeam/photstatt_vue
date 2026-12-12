//导航链接安全校验、检索、分组与统计纯函数
//二期接口改造可继续复用本文件计算逻辑。

import type { SystemRole } from '@/types/Account'
import type {
  NavigationCategory,
  NavigationFilterCriteria,
  NavigationGroup,
  NavigationLinkItem,
  NavigationLinkKind,
  NavigationStats,
} from '@/types/Navigation'

//拆解检索关键词为小写词条数组
function tokenizeKeyword(keyword?: string): string[] {
  if (!keyword) return []
  return keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
}
//按任意空白分词，多词以 AND 关系匹配，口径与计划检索保持一致

//校验站内路由路径格式是否合法
export function isSafeInternalRoute(raw?: string): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  return trimmed.startsWith('/') && !trimmed.startsWith('//')
}
//拦截协议相对路径，防止误将外部域名当作站内路由跳转

//校验外部链接地址协议是否安全
export function isSafeNavigationHref(raw?: string): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true
  return /^https?:\/\//i.test(trimmed)
}
//仅放行 http、https 与单斜杠站内路径，拦截 javascript 等危险协议

//解析单条导航链接的展示形态
export function resolveNavigationLinkKind(item: NavigationLinkItem): NavigationLinkKind {
  if (item.disabled) return 'placeholder'
  if (isSafeInternalRoute(item.to)) return 'internal'
  if (isSafeNavigationHref(item.href)) return 'external'
  return 'placeholder'
}
//优先判定禁用态与站内路由，地址无效或留空时安全降级为占位卡片

//提取卡片底部展示的目标地址摘要
export function formatNavigationDestination(item: NavigationLinkItem): string {
  const kind = resolveNavigationLinkKind(item)
  if (kind === 'internal') {
    return item.to?.trim() ?? ''
  }
  if (kind === 'external') {
    const href = item.href?.trim() ?? ''
    try {
      const parsed = new URL(href)
      return parsed.host || href
    } catch {
      return href
    }
  }
  return '待接入'
}
//外链仅提取域名展示，避免长网址撑破卡片底部排版

//判断指定角色是否有权查看导航项
export function canAccessNavigationLink(
  item: Pick<NavigationLinkItem, 'roles'>,
  role: SystemRole = 'user',
): boolean {
  if (!item.roles || item.roles.length === 0) return true
  return item.roles.includes(role)
}
//缺省角色按普通用户最小权限处理，防止越权展示管理员入口

//判断是否存在已生效的筛选条件
export function hasActiveNavigationFilter(criteria: NavigationFilterCriteria): boolean {
  const hasKeyword = tokenizeKeyword(criteria.keyword).length > 0
  const hasCategory = typeof criteria.categoryId === 'string' && criteria.categoryId.trim() !== ''
  return hasKeyword || hasCategory
}

//按配置顺序升序排列导航分类
export function sortNavigationCategories(
  categories: readonly NavigationCategory[],
): NavigationCategory[] {
  return [...categories].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}
//先拷贝再排序，避免改动外部传入数组引发响应式副作用

//按置顶优先顺序稳定排列链接
export function sortNavigationLinks(links: readonly NavigationLinkItem[]): NavigationLinkItem[] {
  return [...links].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
}
//依赖 ES2019 稳定排序特性，同级链接严格保留配置文件中的书写顺序

//按角色、分类与关键词筛选导航链接
export function filterNavigationLinks(
  links: readonly NavigationLinkItem[],
  criteria: NavigationFilterCriteria = {},
  role: SystemRole = 'user',
): NavigationLinkItem[] {
  const tokens = tokenizeKeyword(criteria.keyword)
  const categoryId = criteria.categoryId?.trim() || ''

  const matched = links.filter((item) => {
    if (!canAccessNavigationLink(item, role)) return false
    if (categoryId && item.categoryId !== categoryId) return false

    if (tokens.length > 0) {
      const haystack = [
        item.title,
        item.description,
        item.badge ?? '',
        item.to ?? '',
        item.href ?? '',
        ...(item.keywords ?? []),
      ]
        .join('\n')
        .toLowerCase()

      if (!tokens.every((token) => haystack.includes(token))) {
        return false
      }
    }

    return true
  })

  return sortNavigationLinks(matched)
}
//用换行符拼接多字段生成检索文本，避免相邻字段首尾拼接产生误命中

//将导航链接按分类聚合并过滤空分组
export function groupNavigationLinks(
  categories: readonly NavigationCategory[],
  links: readonly NavigationLinkItem[],
): NavigationGroup[] {
  const grouped = new Map<string, NavigationLinkItem[]>()
  for (const item of sortNavigationLinks(links)) {
    const bucket = grouped.get(item.categoryId)
    if (bucket) {
      bucket.push(item)
    } else {
      grouped.set(item.categoryId, [item])
    }
  }

  const groups: NavigationGroup[] = []
  for (const category of sortNavigationCategories(categories)) {
    const categoryLinks = grouped.get(category.id)
    if (categoryLinks && categoryLinks.length > 0) {
      groups.push({
        category,
        links: categoryLinks,
      })
    }
  }

  return groups
}
//自动忽略当前筛选条件下无链接的空分组，保持页面结构紧凑

//统计当前可见导航入口的数量分布
export function getNavigationStats(links: readonly NavigationLinkItem[]): NavigationStats {
  let internalCount = 0
  let externalCount = 0
  let placeholderCount = 0

  for (const item of links) {
    const kind = resolveNavigationLinkKind(item)
    if (kind === 'internal') internalCount += 1
    else if (kind === 'external') externalCount += 1
    else placeholderCount += 1
  }

  return {
    totalCount: links.length,
    internalCount,
    externalCount,
    placeholderCount,
  }
}
