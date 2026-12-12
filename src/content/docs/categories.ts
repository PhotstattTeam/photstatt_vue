//帮助文档目录分类配置
//新增分类时同步在 src/types/Docs.ts 的 DOC_CATEGORY_IDS 中登记标识。

import type { DocCategory } from '@/types/Docs'

export const DOC_CATEGORIES: readonly DocCategory[] = [
  {
    id: 'getting_started',
    label: '快速上手',
    description: '帮助你完成账号登录，并快速创建和管理第一条个人计划。',
    order: 1,
  },
  {
    id: 'guides',
    label: '功能指南',
    description: '介绍计划检索、状态管理、数据统计与外观主题等常用操作。',
    order: 2,
  },
]
