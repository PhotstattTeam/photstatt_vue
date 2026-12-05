# Photstatt · 项目计划看板 (`photstatt_vue`)

基于 Vue 3 + TypeScript + Vite 构建的个人计划与日程管理前端应用（Phase 1）。当前阶段采用浏览器 `localStorage` 按登录邮箱隔离持久化，仓储层与视图层已解耦，方便后续平滑切换至后端 API。

---

## 核心功能

- **本地账号与路由守卫**：支持本地注册、登录、退出与受保护路由重定向（含演示账号快捷填入），连续登录失败后自动触发图形人机验证。
- **个人计划管理 (`/`)**：支持通过抽屉新建与编辑计划、四态流转（未开始 / 进行中 / 已完成 / 已取消）、5 分钟刻度起止时间选择、快捷勾选完成与二次确认删除。
- **词条与有效日期检索**：支持按标题/备注多词实时筛选，以及按本地日期重叠筛选当日有效的计划（含跨天排期）。
- **数据统计 (`/insights`)**：实时汇总全部计划、待处理、已完成、完成率、已延期提醒、今日/未来 7 天安排、累计排期时长、四态分布、待推进清单与近期日程时间轴。
- **主题与响应式壳层**：支持浅色 / 深色 / 跟随系统三态主题切换（挂载前预同步避免闪白），自适应桌面侧边栏与移动端布局。

---

## 技术栈

| 类别 | 技术选型 |
| --- | --- |
| 框架与构建 | Vue 3.5、Vite 8、TypeScript |
| 状态与路由 | Pinia 4、Vue Router 5（History 模式、按页懒加载） |
| 样式与组件库 | `photstatt-ui`（内置于 `vendor/`）、Tailwind CSS v4 |
| 测试与代码规范 | Vitest 4、`@vue/test-utils`、Oxlint、ESLint、Prettier |

---

## 目录与文件架构

```text
photstatt_vue/
├── index.html                          # 应用 HTML 入口
├── package.json                        # 依赖声明与开发/构建/测试脚本
├── vite.config.ts                      # Vite 配置（Vue、Tailwind、@ 路径别名）
├── vitest.config.ts                    # Vitest 单元测试配置（jsdom 环境）
├── eslint.config.ts / .oxlintrc.json   # ESLint 与 Oxlint 静态检查配置
├── vendor/
│   └── photstatt-ui-0.0.0-local.tgz    # 自研 UI 组件库本地离线包（随仓库分发）
├── public/
│   └── captcha/                        # 人机验证本地素材与 manifest.json
└── src/
    ├── main.ts                         # 应用入口：主题桥接、预同步与路由就绪后挂载
    ├── main.css                        # 全局样式入口、画布底色与滚动条规范
    ├── App.vue                         # 应用根壳层：主题 Provider、侧边栏、转场与页脚
    ├── router/
    │   ├── index.ts                    # 路由表（/login /register / /insights）与登录守卫
    │   └── redirect.ts                 # 站内安全重定向校验（防开放重定向）
    ├── views/
    │   ├── LoginView.vue               # 本地登录页与人机验证入口
    │   ├── RegisterView.vue            # 本地注册页
    │   ├── TodoHomeView.vue            # 个人计划主页（列表、统计、检索与增删改）
    │   └── InsightsView.vue            # 数据统计页（汇总 KPI、时间/状态分布与时间轴）
    ├── components/
    │   ├── common/                     # 通用壳层组件（AccountMenu / ThemeSwitcher / link）
    │   ├── todo/                       # 计划业务组件（TodoEditorDrawer）
    │   └── captcha/                    # 图形人机验证弹窗与交互组件
    ├── composables/
    │   └── use-captcha-challenge.ts    # 人机验证交互编排组合式函数
    ├── stores/
    │   ├── auth.ts                     # 认证会话状态管理（Pinia）
    │   ├── todo.ts                     # 个人计划列表状态管理（按登录邮箱自动隔离）
    │   └── theme.ts                    # 主题偏好状态管理
    ├── repositories/
    │   ├── account-repository.ts       # 账号仓储接口抽象
    │   ├── local-account-repository.ts # 基于 localStorage 的本地账号仓储
    │   ├── plan-repository.ts          # 计划仓储接口抽象（二期可替换为 HTTP 仓储）
    │   └── local-plan-repository.ts    # 基于 localStorage 按邮箱分键隔离的计划仓储
    ├── services/
    │   └── captcha/                    # 图形验证门禁、清单加载与一次性票据服务
    ├── types/
    │   ├── Account.ts                  # 账号与会话类型定义
    │   ├── TodoConstant.ts             # PersonalPlan 领域模型与四态常量
    │   └── router.ts                   # 路由元信息类型扩展
    └── utils/
        ├── plan.ts                     # 计划标题/备注规范化与状态守卫
        ├── plan-filter.ts              # 词条与有效日期重叠筛选纯函数
        ├── plan-insights.ts            # 统计汇总、已延期与时间分布纯函数
        ├── time.ts                     # 5 分钟刻度取整与时间段格式化
        ├── password.ts                 # 本地密码加盐摘要与长度校验
        ├── session.ts                  # 本地会话读写工具
        └── theme.ts                    # 主题偏好读写与文档属性同步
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
- 不同登录邮箱的个人计划数据相互隔离，分别保存在浏览器 `localStorage` 的 `photstatt.phase1.plans.v1.<email>` 键下。

---

## 常用脚本

```sh
# 类型检查（vue-tsc）
npm run type-check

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

由于项目使用 Vue Router 的 HTML5 History 模式（`/login`、`/register`、`/insights` 等），部署时**必须配置 SPA 回退规则**，将未匹配到静态文件的路径重写回 `/index.html`，否则直接刷新子路由会返回 404。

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
