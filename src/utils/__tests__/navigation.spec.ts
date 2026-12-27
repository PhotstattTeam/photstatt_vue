//导航工具函数安全校验、检索与分组单元测试
//二期接口改造后保留本组纯函数校验用例。

import { describe, expect, it } from 'vitest'

import type { NavigationCategory, NavigationLinkItem } from '@/types/Navigation'
import {
  canAccessNavigationLink,
  filterNavigationLinks,
  formatNavigationDestination,
  getNavigationStats,
  groupNavigationLinks,
  hasActiveNavigationFilter,
  isSafeInternalRoute,
  isSafeNavigationHref,
  resolveNavigationLinkKind,
  sortNavigationCategories,
  sortNavigationLinks,
} from '../navigation'

//构造测试用导航分类与链接夹具
const SAMPLE_CATEGORIES: NavigationCategory[] = [
  { id: 'ext', label: '扩展入口', description: '外部与筹备链接', order: 2 },
  { id: 'core', label: '核心功能', description: '站内主要模块', order: 1 },
]

const SAMPLE_LINKS: NavigationLinkItem[] = [
  {
    id: 'insights',
    title: '数据统计',
    description: '查看完成率与时间轴',
    categoryId: 'core',
    to: '/insights',
    keywords: ['report', '统计'],
  },
  {
    id: 'home',
    title: '个人计划',
    description: '管理每日日程安排',
    categoryId: 'core',
    to: '/',
    pinned: true,
    keywords: ['todo'],
  },
  {
    id: 'admin-doc',
    title: '文档维护指南',
    description: '管理员专用文档入口',
    categoryId: 'core',
    to: '/docs/how-to-add-docs',
    roles: ['admin'],
  },
  {
    id: 'github',
    title: 'GitHub 仓库',
    description: '访问前端开源代码库',
    categoryId: 'ext',
    href: 'https://github.com/PhotstattTeam/photstatt_vue',
    external: true,
  },
  {
    id: 'api',
    title: 'API 文档',
    description: '二期后端接口规范',
    categoryId: 'ext',
  },
]

//验证路由与外链地址安全性及展示形态解析
describe('navigation link safety and resolution', () => {
  it('validates safe internal routes and external hrefs', () => {
    expect(isSafeInternalRoute('/docs')).toBe(true)
    expect(isSafeInternalRoute('//evil.example')).toBe(false)
    expect(isSafeInternalRoute('/\\evil.example')).toBe(false)
    expect(isSafeInternalRoute('https://example.com')).toBe(false)

    expect(isSafeNavigationHref('https://github.com/PhotstattTeam')).toBe(true)
    expect(isSafeNavigationHref('http://localhost:5173')).toBe(true)
    expect(isSafeNavigationHref('/docs')).toBe(true)
    expect(isSafeNavigationHref('https://')).toBe(false)
    expect(isSafeNavigationHref('javascript:alert(1)')).toBe(false)
    expect(isSafeNavigationHref('//evil.example/path')).toBe(false)
    expect(isSafeNavigationHref('/\\evil.example/path')).toBe(false)
  })

  it('resolves internal, external and placeholder link kinds cleanly', () => {
    expect(resolveNavigationLinkKind(SAMPLE_LINKS[0]!)).toBe('internal')
    expect(resolveNavigationLinkKind(SAMPLE_LINKS[3]!)).toBe('external')
    expect(resolveNavigationLinkKind(SAMPLE_LINKS[4]!)).toBe('placeholder')
    expect(resolveNavigationLinkKind({ ...SAMPLE_LINKS[0]!, disabled: true })).toBe('placeholder')
    expect(
      resolveNavigationLinkKind({
        id: 'bad',
        title: '非法外链',
        description: '应降级为占位',
        categoryId: 'ext',
        href: 'javascript:void(0)',
      }),
    ).toBe('placeholder')
  })

  it('formats destination summaries for cards', () => {
    expect(formatNavigationDestination(SAMPLE_LINKS[0]!)).toBe('/insights')
    expect(formatNavigationDestination(SAMPLE_LINKS[3]!)).toBe('github.com')
    expect(formatNavigationDestination(SAMPLE_LINKS[4]!)).toBe('待接入')
  })
})

//验证权限过滤、排序、多词检索、分组与统计
describe('navigation filtering, grouping and stats', () => {
  it('checks role access with user fallback', () => {
    expect(canAccessNavigationLink(SAMPLE_LINKS[0]!, 'user')).toBe(true)
    expect(canAccessNavigationLink(SAMPLE_LINKS[2]!, 'user')).toBe(false)
    expect(canAccessNavigationLink(SAMPLE_LINKS[2]!, 'admin')).toBe(true)
  })

  it('sorts categories by order and places pinned links first', () => {
    expect(sortNavigationCategories(SAMPLE_CATEGORIES).map((item) => item.id)).toEqual([
      'core',
      'ext',
    ])
    expect(sortNavigationLinks(SAMPLE_LINKS).map((item) => item.id)[0]).toBe('home')
  })

  it('filters by role, category and multi-token AND keywords', () => {
    expect(hasActiveNavigationFilter({})).toBe(false)
    expect(hasActiveNavigationFilter({ keyword: '  todo ' })).toBe(true)
    expect(hasActiveNavigationFilter({ categoryId: 'core' })).toBe(true)

    const userAll = filterNavigationLinks(SAMPLE_LINKS, {}, 'user')
    expect(userAll.map((item) => item.id)).toEqual(['home', 'insights', 'github', 'api'])

    const adminAll = filterNavigationLinks(SAMPLE_LINKS, {}, 'admin')
    expect(adminAll.map((item) => item.id)).toContain('admin-doc')

    const keywordMatch = filterNavigationLinks(SAMPLE_LINKS, { keyword: '完成率 report' }, 'user')
    expect(keywordMatch.map((item) => item.id)).toEqual(['insights'])

    const categoryMatch = filterNavigationLinks(SAMPLE_LINKS, { categoryId: 'ext' }, 'user')
    expect(categoryMatch.map((item) => item.id)).toEqual(['github', 'api'])
  })

  it('groups links into non-empty ordered sections and computes stats', () => {
    const visible = filterNavigationLinks(SAMPLE_LINKS, {}, 'user')
    const groups = groupNavigationLinks(SAMPLE_CATEGORIES, visible)
    expect(groups.map((group) => group.category.id)).toEqual(['core', 'ext'])
    expect(groups[0]!.links.map((item) => item.id)).toEqual(['home', 'insights'])

    const filteredGroups = groupNavigationLinks(
      SAMPLE_CATEGORIES,
      filterNavigationLinks(SAMPLE_LINKS, { keyword: 'github' }, 'user'),
    )
    expect(filteredGroups.map((group) => group.category.id)).toEqual(['ext'])

    expect(getNavigationStats(visible)).toEqual({
      totalCount: 4,
      internalCount: 2,
      externalCount: 1,
      placeholderCount: 1,
    })
  })
})
