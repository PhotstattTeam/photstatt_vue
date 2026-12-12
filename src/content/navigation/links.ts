//导航页分类与链接集中配置清单
//二期可将静态数组替换为后端接口数据。

import type { NavigationCategory, NavigationLinkItem } from '@/types/Navigation'

//定义导航分类配置清单
export const NAVIGATION_CATEGORIES: readonly NavigationCategory[] = [
  {
    id: 'workspace',
    label: '核心工作区',
    description: '日常计划管理、进度统计与使用文档的站内快捷入口。',
    order: 1,
  },
  {
    id: 'project',
    label: '项目与维护',
    description: '代码仓库与面向管理员的站点维护资源。',
    order: 2,
  },
  {
    id: 'extensions',
    label: '扩展与外链',
    description: '预留的友情链接、开放 API 服务及后续拓展入口。',
    order: 3,
  },
]
//新增分类只需在此追加对象，页面会自动生成对应分组卡片与筛选标签

//定义导航链接集中配置数组
export const NAVIGATION_LINKS: readonly NavigationLinkItem[] = [
  {
    id: 'todo-home',
    title: '个人计划',
    description: '创建、筛选与推进个人待办日程，查看逾期与临近截止提醒。',
    categoryId: 'workspace',
    to: '/',
    badge: '核心',
    badgeType: 'info',
    keywords: ['todo', '计划', '待办', '日程', '首页'],
    pinned: true,
  },
  {
    id: 'plan-insights',
    title: '数据统计',
    description: '汇总计划完成率、四态分布、未来 7 天排期与近期日程时间轴。',
    categoryId: 'workspace',
    to: '/insights',
    badge: '实时',
    badgeType: 'success',
    keywords: ['insights', '统计', '进度', '时间轴', '报表'],
  },
  {
    id: 'help-docs',
    title: '帮助文档',
    description: '查阅 Photstatt 常用功能的操作步骤、检索技巧与使用说明。',
    categoryId: 'workspace',
    to: '/docs',
    badge: '指南',
    badgeType: 'default',
    keywords: ['docs', '文档', '教程', '使用指南', 'markdown'],
  },
  {
    id: 'github-repo',
    title: 'GitHub 仓库',
    description: '查看 photstatt_vue 前端源码、提交记录与项目说明文档。',
    categoryId: 'project',
    href: 'https://github.com/PhotstattTeam/photstatt_vue',
    external: true,
    badge: '开源',
    badgeType: 'default',
    keywords: ['github', '源码', '仓库', 'git'],
  },
  {
    id: 'docs-authoring',
    title: '文档维护指南',
    description: '了解如何新增 Markdown 帮助文档、配置封面图与设置访问权限。',
    categoryId: 'project',
    to: '/docs/how-to-add-docs',
    badge: '仅管理员',
    badgeType: 'warning',
    keywords: ['admin', '文档', '维护', 'frontmatter'],
    roles: ['admin'],
  },
  {
    id: 'friend-links',
    title: '友情链接',
    description: '查看团队关联项目、核心技术生态文档与推荐合作友站。',
    categoryId: 'extensions',
    to: '/friends',
    badge: '站内',
    badgeType: 'info',
    keywords: ['友链', '友情链接', '伙伴', 'friends'],
  },
  {
    id: 'open-api',
    title: 'API',
    description: '面向外部的公开数据服务页面，供自动化抓取站点信息。',
    categoryId: 'extensions',
    badge: '筹备中',
    badgeType: 'default',
    keywords: ['api', '服务', '抓取', '自动化', '开放数据'],
  },
  {
    id: 'api-reference',
    title: 'API 接口文档',
    description: '面向二期后端联调的内部接口契约与鉴权说明页面。',
    categoryId: 'extensions',
    badge: '仅管理员',
    badgeType: 'warning',
    keywords: ['api', '接口', '契约', '后端', '联调', 'admin'],
    roles: ['admin'],
  },
]
//新增站内链接填写 to，新增外链填写 href 并设 external 为 true，留空自动渲染占位卡片
