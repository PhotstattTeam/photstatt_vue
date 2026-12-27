# Photstatt · 项目计划看板 (`photstatt_vue`)

基于 Vue 3 + TypeScript + Vite 构建的个人计划、数据统计与帮助文档前端应用（Phase 1）。当前阶段采用浏览器 `localStorage` 按登录邮箱隔离持久化，仓储层与视图层已解耦，便于二期平滑切换至后端 API。

---

## 核心功能

- **本地账号、角色权限、跨标签页同步与人机验证 (`/login`、`/register`、`/403`)**
  - 支持本地注册、登录、退出与演示账号快捷填入；内置 `admin` / `user` 系统角色区分，未登录访问受保护路由自动跳转登录并经站内安全校验防开放重定向，越权访问受角色保护路由自动拦截至 `/403`。
  - 支持多标签页状态同步（监听 `storage` 事件）：任一标签页登出、切换账号、修改同账号计划或切换主题时，其余标签页自动刷新状态、关闭旧账号编辑抽屉/弹窗并校正路由权限。
  - 集成 3×3 九宫格图形人机验证：注册提交必经验证，登录连续失败 2 次后按「邮箱 + 客户端全局」双轨触发；连续验证失误 3 次进入 30 秒限流锁；验证通过签发绑定场景与邮箱的一次性 `ticket`（切换邮箱自动作废）；验证弹窗内置焦点陷阱、背景 `inert`/`aria-hidden` 隔离与全局 `Escape` 拦截。
- **个人计划管理与紧急度预警 (`/`)**
  - 支持右侧抽屉新建/编辑计划、四态流转（未开始 / 进行中 / 已完成 / 已取消）、5 分钟刻度起止时间选择、列表快捷勾选完成与二次确认硬删除。
  - 支持自定义彩色标签（含四象限预设、历史标签复用、实时调色与独立键盘可操作移除按钮）及计划图片附件（支持本地选择、拖拽、粘贴压缩与外链添加，列表提供缩略图与大图预览弹窗）。
  - 内置三级紧急度预警：自动识别「已逾期」（红框与标签）和「24h 内截止」（橙框与标签），同步驱动列表卡片变体与行内高亮，并通过 `useLiveClock` 定时及切回前台时自动刷新，跨过截止时间无需手动刷新页面。
  - 支持按标题/备注多词（空格 AND）实时检索、按本地日期半开区间重叠筛选当日有效日程（含跨天排期），以及按自定义标签筛选；无匹配结果时展示人物插画空态卡与一键清空。
- **数据统计 (`/insights`)**
  - 与个人计划主页实时共享状态，汇总全部计划、待处理、已完成、完成率与整体完成进度条。
  - 提供时间分布看板（已延期提醒、24h 临近截止计数、今日安排、未来 7 天日程、非已取消累计排期时长）、四态占比分布、当前账号与本地存储元数据、带标签与附图计数的待推进清单及近期日程时间轴，并随时间推移与跨本地午夜自动刷新。
- **Markdown 帮助文档中心 (`/docs`、`/docs/:slug`)**
  - 独立文档布局（避免双侧栏），含粘性面包屑顶栏、紧凑账号菜单与左侧可折叠分类目录树（移动端自动收起为抽屉）。
  - 基于 `src/content/docs/**/*.md` 自动扫描，支持 YAML Frontmatter（含 `visibility: all | admin` 权限控制与行尾 `#` 注释剥离）、正文插图（相对路径资产 / `public/` / 外链，含非法 `%` 编码安全容错）、内置几何封面与外图失败回退、中英文自动字数统计、置顶与日期排序及上下篇导航。
  - 使用 `markdown-it` + `DOMPurify` 安全渲染防 XSS；阅读态自动切换三栏布局，在右侧展示「本页面索引」（TOC）大纲导航，支持标题锚点全局唯一去重、按层级缩进、滚动联动高亮与点击平滑跳转；无权访问管理员文档时展示 403 状态插画卡。
- **站点导航页 (`/navigation`)**
  - 由 `src/content/navigation/links.ts` 单文件集中维护分类与磁贴，支持站内路由、外部链接与「筹备中」占位磁贴三种形态自动识别，以及安全协议校验。
  - 提供入口统计、多词空格 AND 实时检索、无障碍分类筛选按钮组（`role="group"` + `aria-pressed`）与基于 `roles` 的角色可见性控制（区分面向外部用户的公开 `API` 服务入口与仅管理员可见的内部 `API 接口文档` 契约页）。
- **友情链接页 (`/friends`)**
  - 由 `src/content/friends/links.ts` 单文件集中维护友站列表，采用全站统一页头与 4 列响应式居中竖排卡片网格。
  - 支持站点 Logo 图标（支持外链或 `public/` 根路径，无图或加载失败自动留白对齐）、置顶排序、临时停用及外链安全跳转（`noopener noreferrer`）。
- **状态插画体系、主题与响应式壳层**
  - 已启用 6 种透明底状态人物立绘映射（`public/state/`：`access`、`not_found`、`illegal_action`、`internal_server_error`、`request_timeout`、`too_many_requests`），由 `StateCharacterCard` 统一支持破框（`cutout`）与装裱（`framed`）两种视觉形态及语义柔光，用于空态、403、404 与异常提示。
  - 支持浅色 / 深色 / 跟随系统三态主题切换（挂载前预同步避免深色闪白），搭配侧边栏共享悬停框、跨模块全屏转场（文档模块内切换自动跳过）及桌面/移动端自适应布局。

---

## 技术栈

| 类别 | 技术选型 |
| --- | --- |
| 框架与构建 | Vue 3.5、Vite 8、TypeScript 6 |
| 状态与路由 | Pinia 4、Vue Router 5（History 模式、按页懒加载） |
| 样式与组件库 | `photstatt-ui`（内置于 `vendor/`）、Tailwind CSS v4 |
| 文档解析与安全 | `markdown-it` 15、`DOMPurify` 3 |
| 测试与代码规范 | Vitest 4、`@vue/test-utils`、Oxlint、ESLint 10、Prettier |

---

## 目录与文件架构

```text
photstatt_vue/
├── index.html                              # 应用 HTML 入口
├── package.json                            # 依赖声明与开发/构建/测试脚本
├── vite.config.ts                          # Vite 配置（Vue、Tailwind、@ 路径别名）
├── vitest.config.ts                        # Vitest 单元测试配置（jsdom 环境）
├── eslint.config.ts / .oxlintrc.json       # ESLint 与 Oxlint 静态检查配置
├── docs/                                   # 开发者工程指南（phase-1-guide / lab-sync-guide）
├── vendor/
│   └── photstatt-ui-0.0.0-local.tgz        # 自研 UI 组件库本地离线包（随仓库分发）
├── public/
│   ├── captcha/                            # 人机验证本地图片素材与 manifest.json
│   └── state/                              # 7 张透明底状态人物立绘 PNG
└── src/
    ├── main.ts                             # 应用入口：主题桥接、预同步与路由就绪后挂载
    ├── main.css                            # 全局样式入口、画布底色与滚动条规范
    ├── styles/
    │   └── theme-overrides.css             # 应用层主题微调样式
    ├── App.vue                             # 应用根壳层：主题/消息 Provider、侧边栏、转场、页脚与跨标签页同步
    ├── router/
    │   ├── index.ts                        # 路由表（/login /register / /insights /docs /docs/:slug /navigation /friends /403）与守卫
    │   └── redirect.ts                     # 站内安全重定向校验（防开放重定向）
    ├── views/
    │   ├── LoginView.vue                   # 本地登录页与人机验证入口
    │   ├── RegisterView.vue                # 本地注册页与人机验证入口
    │   ├── TodoHomeView.vue                # 个人计划主页（列表、统计、预警、检索与增删改）
    │   ├── InsightsView.vue                # 数据统计页（汇总 KPI、时间/状态分布与时间轴）
    │   ├── docs.vue                        # 帮助文档中心（目录、卡片列表、Markdown 阅读与右侧索引）
    │   ├── NavigationView.vue              # 站点导航页（磁贴分组、检索筛选与角色可见控制）
    │   ├── FriendsView.vue                 # 友情链接页（4 列响应式居中友站卡片网格）
    │   └── ForbiddenView.vue               # 通用 403 无访问权限状态页
    ├── components/
    │   ├── common/                         # 通用壳层组件（AppPage / AccountMenu / ThemeSwitcher / StateCharacterCard / link）
    │   ├── todo/                           # 计划业务组件（TodoEditorDrawer / PlanTagEditor / PlanImageAttachments / PlanTagBadge）
    │   ├── captcha/                        # 图形人机验证弹窗与九宫格（CaptchaDialog / ChallengeSheet / ImageChallenge）
    │   ├── docs/                           # 文档中心组件（DocSidebar / DocCard / DocArticleReader / DocCoverArtwork / DocToc）
    │   ├── navigation/                     # 导航页磁贴组件（NavigationLinkCard）
    │   └── friends/                        # 友情链接卡片组件（FriendLinkCard）
    ├── content/
    │   ├── docs/                           # Markdown 帮助文档源目录（categories.ts、guides/*.md）
    │   ├── navigation/                     # 导航页分类与磁贴集中配置（links.ts）
    │   └── friends/                        # 友情链接站点集中配置（links.ts）
    ├── composables/
    │   ├── use-captcha-challenge.ts        # 人机验证交互编排组合式函数
    │   └── use-live-clock.ts               # 定时及切回前台刷新的实时时钟组合式函数
    ├── stores/
    │   ├── auth.ts                         # 认证会话与系统角色状态管理（Pinia）
    │   ├── todo.ts                         # 个人计划列表状态管理（随登录邮箱同步隔离）
    │   └── theme.ts                        # 主题偏好状态管理
    ├── repositories/
    │   ├── account-repository.ts           # 账号仓储接口抽象
    │   ├── local-account-repository.ts     # 基于 localStorage 的本地账号仓储
    │   ├── plan-repository.ts              # 计划仓储接口抽象（二期可替换为 HTTP 仓储）
    │   ├── local-plan-repository.ts        # 基于 localStorage 按邮箱分键隔离的计划仓储
    │   ├── docs-repository.ts              # 帮助文档仓储接口抽象
    │   └── local-docs-repository.ts        # 基于 import.meta.glob 自动扫描与角色过滤的 Markdown 文档仓储
    ├── services/
    │   └── captcha/                        # 图形验证门禁、清单加载、动态出题与一次性票据服务
    ├── types/
    │   ├── Account.ts                      # 账号、会话与系统角色类型定义
    │   ├── TodoConstant.ts                 # PersonalPlan 领域模型与四态常量
    │   ├── Docs.ts                         # 帮助文档分类、可见性与文章实体类型定义
    │   ├── Navigation.ts                   # 导航页分类、磁贴与筛选类型定义
    │   ├── Friends.ts                      # 友情链接站点实体与状态类型定义
    │   └── router.ts                       # 路由元信息类型扩展
    └── utils/
        ├── plan.ts                         # 计划标题/备注、自定义标签配色与图片附件校验压缩工具
        ├── plan-filter.ts                  # 词条与有效日期重叠筛选纯函数
        ├── plan-insights.ts                # 统计汇总、已延期与时间分布纯函数
        ├── plan-urgency.ts                 # 逾期与 24h 临近截止紧急度判定
        ├── time.ts                         # 5 分钟刻度取整与时间段格式化
        ├── docs.ts                         # 文档中英文字数统计、排序、筛选与相邻篇工具
        ├── markdown.ts                     # Frontmatter 解析、图片路径映射、TOC 锚点提取与安全渲染
        ├── navigation.ts                   # 导航链接安全校验、角色过滤、检索、分组与统计纯函数
        ├── friends.ts                      # 友链外链与图标协议校验、状态解析与排序纯函数
        ├── state-artwork.ts                # 6 种已启用页面状态插画元数据与路径解析
        ├── account-rules.ts                # 账号邮箱、密码与显示名统一校验常量与表单规则
        ├── password.ts                     # 本地密码加盐摘要与 UTF-8 字节长度校验
        ├── session.ts                      # 本地会话读写与角色补全工具
        └── theme.ts                        # 主题偏好读写与文档属性同步
```

> 各业务与工具目录下对应的 `__tests__/` 均包含 Vitest 单元测试文件。

---

## 环境要求

- **Node.js**：`^22.18.0` 或 `>= 24.12.0`（见 [package.json](package.json) `engines` 字段）
- **包管理器**：推荐使用 `npm`（仓库已提交 `package-lock.json` 与 `vendor/photstatt-ui-0.0.0-local.tgz`）

---

## 安装与本地开发

### 1. 克隆仓库并安装依赖

```sh
git clone https://github.com/PhotstattTeam/photstatt_vue.git
cd photstatt_vue
npm install
```

> 自研组件库 `photstatt-ui` 已内置于 `vendor/photstatt-ui-0.0.0-local.tgz`，执行 `npm install` 会自动完成本地安装，无需额外配置私有源或鉴权 Token。

### 2. 启动开发服务器

```sh
npm run dev
```

启动后默认访问终端输出的本地地址（通常为 `http://localhost:5173`）。

- 在登录页可点击「填入演示账号」快速体验（`demo@photstatt.local` / `demo12345`），也可前往 `/register` 注册新的本地账号。
- 开发环境下可在登录/注册页 URL 后追加 `?captchaDebug=1`，开启人机验证弹窗中的「自动选择答案（DEV）」辅助调试按钮。

---

## 本地存储键一览（Phase 1）

| `localStorage` 键名 | 用途 |
| --- | --- |
| `photstatt.phase1.accounts.v1` | 本地注册账号表（含内置演示账号与预置管理员角色信息） |
| `photstatt.phase1.session.v1` | 当前登录会话（邮箱、显示名与系统角色） |
| `photstatt.phase1.plans.v1.<email>` | 按归一化邮箱隔离的个人计划数据 |
| `photstatt.phase1.theme.v1` | 外观主题偏好（`light` / `dark` / `system`） |
| `photstatt.phase1.captcha.gate.v1` | 登录失败计数与验证限流锁状态 |

---

## 内容维护指南

### 1. 添加或删除帮助文档（Markdown）

帮助文档通过 `import.meta.glob` 自动扫描 `src/content/docs/**/*.md`，**增删 `.md` 文件即可生效，无需修改路由或 TS 代码**：

```markdown
---
title: 我的第一篇指南
categoryId: getting_started
publishedAt: 2026-12-12
visibility: all
pinned: true
coverVariant: timeline
coverImage: ./assets/cover.png
---

## 操作步骤

正文支持标题、列表、表格、引用块、代码块、链接与插图；`h1`–`h4` 标题会自动生成右侧「本页面索引」。

![界面截图](./assets/screenshot.png)
```

- 常用 Frontmatter 字段说明：`categoryId` 可选 `getting_started | guides`（放到同名子目录时可省略）；`visibility` 可选 `all | admin`（缺省按 `all` 处理，`admin` 仅管理员可见）；`pinned` 可选 `true | false`；`coverVariant` 可选 `blueprint | grid | timeline | shield | filter | insights`；`coverImage` 支持相对路径、`/public` 根路径或 `https` 外链。
- 图片可放在 `src/content/docs/assets/` 并用相对路径引用（Vite 自动打包），或放进 `public/` 通过根路径引用。
- 若需新增文档分类，同步更新 `src/types/Docs.ts` 的 `DOC_CATEGORY_IDS` 与 `src/content/docs/categories.ts`。
- 仓库 `src/content/docs/guides/` 下已内置 3 篇管理员维护手册（`how-to-add-docs.md`、`how-to-add-friends.md`、`how-to-add-navigation-tiles.md`），管理员登录后可在 `/docs` 直接查阅。
- **一期静态打包边界**：当前所有 `.md` 文件在构建期通过 `import.meta.glob` 打包进前端静态资源，`visibility: admin` 仅作前端界面展示隔离；请勿在前端仓库文档中存放敏感凭证，真实权限隔离需在二期接入后端受保护文档接口后完成。

### 2. 维护导航页面磁贴 (`/navigation`)

直接编辑 `src/content/navigation/links.ts` 即可增删或调整导航分类与磁贴，无需修改页面或路由代码：

- **站内磁贴**：填写单斜杠开头的 `to`（如 `to: '/insights'`）。
- **外链磁贴**：填写 `href: 'https://...'`（默认新标签页打开，设 `external: false` 可在当前页打开）。
- **占位磁贴**：`to` 与 `href` 均留空（或设 `disabled: true`），自动展示为「筹备中」占位态。
- **权限与检索**：通过 `roles: ['admin']` 限制仅管理员可见，通过 `keywords` 补充检索词条，新增分类直接在 `NAVIGATION_CATEGORIES` 中追加对象即可。

### 3. 维护友情链接 (`/friends`)

直接编辑 `src/content/friends/links.ts` 中的 `FRIEND_LINKS` 数组即可管理友站卡片：

```ts
{
  id: 'site-key',
  name: '站点名称',
  description: '友站简介说明',
  href: 'https://example.com',
  avatar: 'https://example.com/logo.png', // 可选，支持外链或 /public 根路径
  pinned: false,                          // 可选：置顶展示
}
```

### 4. 更新人机验证题库

人机验证在运行时读取 `public/captcha/manifest.json`（至少包含 2 个有效分类且合计不少于 9 张图片），替换或扩充 `public/captcha/` 下的素材并同步更新 `manifest.json` 即可热生效。

---

## 常用脚本

```sh
# 类型检查（vue-tsc）
npm run type-check

# 静态检查（仅校验不自动修改，适合 CI / 自检）
npm run lint:check

# 代码静态检查并自动修复（oxlint + eslint）
npm run lint

# 运行单元测试（单次执行）
npm run test:unit -- --run

# 交互式监听单元测试
npm run test:unit

# 代码格式化（Prettier）
npm run format

# 生产环境打包（并行执行类型检查 + Vite 构建）
npm run build

# 本地预览生产构建产物
npm run preview
```

---

## 部署指南

执行 `npm run build` 后，所有静态产物会输出至 `dist/` 目录，可直接托管到 Nginx、Cloudflare Pages、Vercel、Netlify 或任意静态站点服务。

由于项目使用 Vue Router 的 HTML5 History 模式（`/login`、`/register`、`/insights`、`/docs`、`/docs/:slug`、`/navigation`、`/friends`、`/403` 等），部署时**必须配置 SPA 回退规则**，将未匹配到静态文件的路径重写回 `/index.html`，否则直接刷新子路由会返回 404。

### Nginx 配置示例

```nginx
server {
  listen 80;
  server_name your-domain.example;

  root /var/www/photstatt_vue/dist;
  index index.html;

  location / {
    try_files $uri $uri/ /index.html;
  }

  location /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
  }
}
```

### 更新内置 UI 组件库 (`vendor/`)

当自研 `photstatt-ui` 发布新构建包时：

1. 将新的 `.tgz` 产物放入 `vendor/` 目录（建议递增文件名版本号以避免 npm 缓存复用旧包）。
2. 更新 `package.json` 中 `dependencies["photstatt-ui"]` 指向新路径。
3. 运行 `npm install` 刷新 `package-lock.json`，并执行 `npm run type-check && npm run lint && npm run test:unit -- --run && npm run build` 回归验证后提交。
