---
title: 如何正确添加导航页面磁贴
categoryId: guides
publishedAt: 2026-12-12
visibility: admin
pinned: false
coverVariant: filter
---

本文档面向系统管理员，说明如何在 Photstatt「导航页面」（`/navigation`）中新增、修改、分组、配置权限与停用导航磁贴卡片。

## 快速新增一个导航磁贴

导航页面由单一配置文件驱动，增删磁贴或调整分组均无需改动页面组件与路由代码：

1. 打开配置文件 `src/content/navigation/links.ts`。
2. 确认目标分组标识已在 `NAVIGATION_CATEGORIES` 中存在（内置 `workspace`、`project`、`extensions`）。
3. 在 `NAVIGATION_LINKS` 数组中追加一条磁贴配置并保存，页面会自动刷新统计计数、检索索引与分组卡片。

### 三种磁贴形态示例

系统会根据字段自动识别磁贴形态，无需手动指定类型：

```ts
// 1. 站内页面磁贴：填写以单斜杠开头的 to
{
  id: 'plan-insights',
  title: '数据统计',
  description: '汇总计划完成率、四态分布与近期日程时间轴。',
  categoryId: 'workspace',
  to: '/insights',
  badge: '实时',
  badgeType: 'success',
  keywords: ['insights', '统计', '报表'],
}

// 2. 外部链接磁贴：填写 href，默认新标签打开
{
  id: 'github-repo',
  title: 'GitHub 仓库',
  description: '查看 photstatt_vue 前端源码与项目说明文档。',
  categoryId: 'project',
  href: 'https://github.com/PhotstattTeam/photstatt_vue',
  external: true,
  badge: '开源',
  badgeType: 'default',
  keywords: ['github', '源码', '仓库'],
}

// 3. 筹备中占位磁贴：to 与 href 均留空（或设 disabled: true）
{
  id: 'open-api',
  title: 'API',
  description: '面向外部的公开数据服务页面，供自动化抓取站点信息。',
  categoryId: 'extensions',
  badge: '筹备中',
  badgeType: 'default',
  keywords: ['api', '服务', '抓取'],
}
```

## 磁贴字段说明（NavigationLinkItem）

配置项类型定义位于 `src/types/Navigation.ts`，完整字段如下：

| 字段名 | 是否必填 | 可选值 / 类型 | 说明 |
| --- | --- | --- | --- |
| `id` | 必填 | 唯一字符串 | 磁贴唯一标识，建议使用英文短横线命名 |
| `title` | 必填 | 字符串 | 磁贴标题，同时参与顶部关键词检索 |
| `description` | 必填 | 字符串 | 磁贴简介，说明该入口的用途 |
| `categoryId` | 必填 | 分类 `id` | 归属分组标识，需与 `NAVIGATION_CATEGORIES` 中的 `id` 对应 |
| `to` | 可选 | 单斜杠站内路径（如 `/docs`） | 站内 Vue Router 跳转路径；同时存在 `to` 和 `href` 时优先按站内路由处理 |
| `href` | 可选 | `https://` / `http://` / 单斜杠路径 | 外部链接地址；底部摘要会自动提取域名展示 |
| `external` | 可选 | `boolean` | 外链默认新标签打开；显式设为 `false` 时在当前窗口打开 |
| `badge` | 可选 | 字符串 | 磁贴右上角状态或分类角标文案（如 `核心`、`开源`、`仅管理员`） |
| `badgeType` | 可选 | `default` / `info` / `success` / `warning` | 右上角角标语义色，默认 `default` |
| `keywords` | 可选 | `string[]` | 额外检索关键词，与标题、简介、角标和地址共同支持空格多词 AND 检索 |
| `roles` | 可选 | `('admin' \| 'user')[]` | 角色可见性控制；省略时所有登录用户均可见 |
| `pinned` | 可选 | `boolean` | 设为 `true` 时在所属分类内置顶展示 |
| `disabled` | 可选 | `boolean` | 设为 `true` 时强制降级为不可点击占位磁贴 |

## 权限控制与安全规范

### 配置仅管理员可见磁贴

对于内部维护手册或内部接口契约页面，应显式限制仅管理员可见，并与面向普通用户的公开服务页区分：

```ts
{
  id: 'api-reference',
  title: 'API 接口文档',
  description: '面向二期后端联调的内部接口契约与鉴权说明页面。',
  categoryId: 'extensions',
  badge: '仅管理员',
  badgeType: 'warning',
  keywords: ['api', '接口', '契约', '后端', 'admin'],
  roles: ['admin'],
}
```

- 普通用户访问 `/navigation` 时会自动过滤带 `roles: ['admin']` 的磁贴，顶部统计数字与分类计数也会同步排除。
- 若某个分类下没有任何对当前角色可见的磁贴，该分类的筛选标签与分组卡片都会自动隐藏，不会出现空分组。

### 路由与外链协议校验

- `to` 必须以单个 `/` 开头，自动拦截协议相对路径（`//evil.example`）；
- `href` 仅放行 `http://`、`https://` 与单斜杠站内路径，拦截 `javascript:` 等不安全协议；
- 协议校验未通过的条目会自动降级为「筹备中」占位磁贴，防止产生无效或危险链接。

> **一期静态打包安全提示**：当前 Phase 1 阶段配置文件会打包进前端静态产物中，`roles` 仅负责界面分层展示，**切勿在前端导航配置中写入敏感内网地址、密钥或内部凭证**。

## 新增或调整导航分类

若需扩展新的磁贴分组，直接编辑 `src/content/navigation/links.ts` 中的 `NAVIGATION_CATEGORIES`：

```ts
export const NAVIGATION_CATEGORIES: readonly NavigationCategory[] = [
  {
    id: 'tools',
    label: '效率工具',
    description: '常用的在线辅助工具与外部效率平台。',
    order: 4,
  },
]
```

- 分组与顶部筛选标签均按 `order` 字段升序排列；
- 将新磁贴的 `categoryId` 设为新分组的 `id` 后，页面会自动渲染对应分组卡片。

> **提交前自检**：新增或修改磁贴后，建议运行 `npm run type-check && npm run lint && npm run test:unit -- --run` 验证配置无误。
