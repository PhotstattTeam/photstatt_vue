# 一期开发计划：登录 + 个人 Todo

| 项目 | 内容 |
| --- | --- |
| 迭代 | Phase 1 |
| 日期 | 2026-11-22 |
| 范围 | 登录、Web 本地注册、个人 Todo（后端 + Web + 移动端） |
| 关联文档 | [PRD](prd.md)、[OpenAPI 契约](../photstatt_api/docs/openapi.yaml) |
| 状态 | 待评审 / 待开工（2026-11-29：Web 端新增本地 JSON 注册） |

---

## 0. 先说明「一期」指什么

本文的「一期」是当前迭代切片，**不是 PRD 第 8 节定义的完整 MVP**。本期刻意只做两件事：

1. **登录与注册**：后端可用的账号与令牌体系；Web 端额外提供一个完全本地的 JSON 账号注册与登录演示。
2. **个人 Todo**：个人计划的增删改查，先落在 Web 与移动端首页。

PRD 中的项目、子项目、Issue 池、排期、项目计划、任务、甘特图、思维导图、个人计划组、离线同步、审计日志、RBAC，全部不在本期。

> PRD 没有定义登录与账号开通方式。本期按第 2 节的最小方案落地，并在第 11 节列为待产品确认事项。若结论不同，只影响认证层，不影响 Todo 模型与客户端页面。

---

## 1. 目标与范围

### 1.1 本期交付物

| 交付物 | 本期完成 | 本期不做 |
| --- | --- | --- |
| `photstatt_api`（Go） | 接入真实 Postgres；用户注册/登录/刷新/登出；当前用户；个人计划 RESTful CRUD；迁移、种子、测试、OpenAPI | 项目/Issue/任务、RBAC、审计、计划组、进度 |
| `photstatt_vue`（Vue 3） | 首页 Todo 增删改查（本地持久化）；注册页与登录页（本地 JSON 账号，演示）；路由守卫 | 调用后端 API、真实鉴权、计划组、日历/甘特图 |
| `photstatt_app`（Flutter） | 首页 Todo 增删改查（本地持久化）；登录页（本地演示登录）；会话 gate | 调用后端 API、域名绑定、离线同步、项目能力 |
| `docs` | 本计划、API 契约（OpenAPI） | — |

### 1.2 范围内（In Scope）

- 邮箱 + 密码的注册、登录、刷新令牌、登出、获取当前用户（后端）。
- Web 端本地注册：邮箱、显示名、密码写入 localStorage 的 JSON 账号表；注册成功后自动登录，登录只校验本地账号。
- 个人计划（UI 称「Todo」）的创建、列表、详情、部分更新、删除。
- 时间字段按 PRD 要求：开始/结束必填，最小刻度 5 分钟，UTC 存储。
- 数据按登录用户隔离：A 用户永远看不到、改不到 B 用户的个人计划。
- Web 与移动端：本地数据层 + 本地持久化，**不发起任何后端请求**。
- Web：`/register`、`/login`、`/` 三个页面；移动端：首页 Todo + 登录页 + 本地会话 guard。

### 1.3 明确不做（Out of Scope）

| 不做项 | 原因 / 去向 |
| --- | --- |
| 项目、子项目、Issue、项目计划、任务 | 二期及以后 |
| 个人计划组、虚拟项目计划组 | 二期第一项；本期 Todo 为扁平列表 |
| 计划进度 `progress`、任务完成比例 | 依赖任务模型，二期随任务一起做 |
| 审计日志 | 本期为单用户个人数据；上线多人/项目能力前必须补 |
| 系统管理员、项目管理员等角色 | 本期所有登录用户权限相同 |
| 找回密码、邮箱验证、第三方登录 | 不在本期 |
| Web 本地账号的真实安全能力 | 只是演示样本；localStorage 可被用户查看和修改，不构成认证边界 |
| Web/移动端调用后端 | 明确要求「先不接入」；二期用 HTTP Repository 替换本地实现 |
| 移动端绑定后端域名、离线同步、冲突处理 | 二期及以后 |
| 中国法定节假日、甘特图、思维导图 | 不在本期 |
| 生产部署、HTTPS、域名、CI/CD | 本期以本机可运行与可验收为准 |

---

## 2. 关键决策与假设

| # | 决策 | 理由 | 若结论改变的影响 |
| --- | --- | --- | --- |
| D1 | **Todo 直接复用「个人计划 PersonalPlan」模型**：标题、备注、开始时间、结束时间、状态 | 二期接后端时客户端无需换模型；PRD 的个人计划本来就是 Plan | 若产品希望 Todo 只有标题 + 截止时间，需改 API 与客户端表单 |
| D2 | **开始/结束时间必填**，快速新建给默认值（当前时间向下取整到 5 分钟，结束 = 开始 + 1 小时） | 与 PRD「计划起止时间必填、5 分钟刻度」一致 | 改成一个截止时间会简化表单，但与 PRD 冲突 |
| D3 | **登录标识为邮箱 + 密码** | PRD 多处出现按邮箱搜索用户；移动端也便于输入 | 若要用户名/手机号，需扩展 users 表与登录参数 |
| D4 | **JWT access token + 可轮换 refresh token** | 无状态校验、可登出、可撤销；移动端友好 | 若只做 access token，登出无法立即失效；若改 cookie 模式，影响 Web 二期接线 |
| D5 | **注册默认开放，但受 `AUTH_ALLOW_REGISTER` 开关控制** | PRD 未定义账号开通方式；本期需要能创建账号才能验收 | 若改为管理员开通，需加邀请/初始化脚本，登录接口不变 |
| D6 | **客户端本期只做本地持久化**：Web 用 localStorage，移动端用 SharedPreferences | 明确要求不接后端；本地持久化保证刷新/重启不丢数据 | 二期替换为 HTTP Repository 即可，页面不动 |
| D7 | **Web 登录校验本地账号**：`/register` 把邮箱、显示名、盐与密码摘要写入 localStorage；`/login` 只接受已注册账号，注册成功后自动登录 | 本期不接后端，但需要一个完整的「注册 → 登录 → 会话」闭环；密码摘要只是演示，不是安全边界 | 二期接 `/auth/register`、`/auth/login` 后，本地账号层整体删除 |
| D7a | **内置演示账号**：首次初始化本地账号表时写入 `demo@photstatt.local` / `demo12345` | 保留计划中的演示账号，首次打开即可登录验收 | 若不需要，可删除种子逻辑，改为必须先注册 |
| D8 | **个人计划的 `source` 固定为 `personal`** | 与 PRD 的来源字段对齐，便于二期区分项目计划 | 二期新增 `project` 来源 |
| D9 | **本期不做计划状态机强校验**，后端接受四个合法状态值 | Todo 需要「勾选完成 / 取消勾选」的来回切换 | 二期项目计划再按 PRD 状态机收紧 |
| D10 | **删除为硬删除** | 本期是个人本地/单表数据，简单直接 | 二期加软删除与审计 |
| D11 | **时间以 UTC 存储，接口用 RFC3339**，写入时向下取整到 5 分钟 | PRD 非功能要求；避免时区与刻度问题 | 若客户端只传本地时间，接口需明确 offset |
| D12 | **界面语言中文，不引入 i18n 框架** | PRD 与现有界面均为中文；减少依赖 | 后续国际化需抽文案层 |
| D13 | **Web 本地账号与 Todo 均为 JSON + localStorage**：账号存 `photstatt.phase1.accounts.v1`，会话存 `photstatt.phase1.session.v1`，Todo 继续按邮箱分键 | 演示数据可直接检查、重置；刷新/重启不丢 | 二期由服务端账号与 `user_id` 隔离取代 |

---

## 3. 现状与技术基线

| 端 | 现状 | 本期沿用 / 新增 |
| --- | --- | --- |
| 后端 `photstatt_api` | Go 1.26 + Gin + GORM + Postgres 18；已有配置加载、连接池、CORS、`/api/v1/ping`、`/healthz`；goose 迁移目录为空 | 沿用 Gin/GORM/Postgres/goose；新增 JWT、bcrypt、UUID、限流依赖 |
| Web `photstatt_vue` | Vue 3.5 + TS + Vite 8 + Pinia 4 + Vue Router 5 + Tailwind 4；当前是模板页，路由为空 | 沿用现有栈；不新增 UI 组件库 |
| 移动端 `photstatt_app` | Flutter + `luamris_ui` v0.5.4 + `dio` + `intl`；当前是组件库演示页 | 沿用 `luamris_ui` 与现有主题；新增 `shared_preferences`、`uuid` |
| 仓库 | 三个子项目各自是独立 git 仓库，根目录不是 git 仓库 | 每个仓库单独分支、提交、评审 |

**移动端非显然约定**：当前 Flutter 版本把 Material / Cupertino 拆成了独立包，入口文件使用的是 `package:material_ui/material_ui.dart` 与 `package:cupertino_ui/cupertino_ui.dart`。新页面应沿用这两个 import，不要回退到 `package:flutter/material.dart`。

---

## 4. 总体方案与实施顺序

### 4.1 一期数据流

```
┌──────────────── Web ────────────────┐        ┌──────────── Mobile ────────────┐
│ LoginView ──本地会话──► AuthStore    │        │ LoginPage ──本地会话──► Auth   │
│ TodoHomeView ──► TodoStore           │        │ TodoHomePage ──► TodoController│
│                    │                 │        │                    │           │
│            LocalPlanRepository       │        │            LocalPlanRepository │
│                    │                 │        │                    │           │
│              localStorage            │        │            SharedPreferences   │
└──────────────────────────────────────┘        └────────────────────────────────┘
                 ╲ no HTTP ╱                                 ╲ no HTTP ╱
                  ╲       ╱                                   ╲       ╱
              ┌───────────────────── 后端（独立验收）─────────────────────┐
              │ Gin API ── AuthService / PlanService ── GORM ── Postgres  │
              │ 仅用 curl / 集成测试验证，客户端不调用                        │
              └────────────────────────────────────────────────────────────┘
```

---

## 5. 后端设计

### 5.1 数据模型

数据库为**真实 Postgres**（沿用现有 `internal/database.NewPostgres`），不使用 SQLite 或内存库；建表与变更全部由 goose 迁移管理，服务启动不执行 AutoMigrate。

```text
users 1 ──── N refresh_tokens
users 1 ──── N personal_plans
```

**users**

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| id | uuid | PK，默认 `gen_random_uuid()` |
| email | text | 非空；服务层统一小写；唯一索引 `lower(email)` |
| password_hash | text | bcrypt，非空；绝不返回给客户端 |
| display_name | text | 1–50 字符 |
| created_at / updated_at | timestamptz | 非空 |

**refresh_tokens**

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| id | uuid | PK |
| user_id | uuid | FK → users，级联删除 |
| token_hash | text | 唯一；存 SHA-256，不存原文 |
| expires_at | timestamptz | 非空 |
| revoked_at | timestamptz | 可空；非空即已失效 |
| user_agent | text | 可空，便于排查 |
| created_at | timestamptz | 非空 |

**personal_plans**

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| id | uuid | PK |
| user_id | uuid | FK → users，级联删除；所有查询必须带此条件 |
| title | text | 1–200 字符 |
| note | text | 默认 `''`，≤2000 字符 |
| start_at / end_at | timestamptz | 非空；`end_at > start_at`；5 分钟网格 |
| status | text | `not_started / in_progress / completed / cancelled` |
| source | text | 固定 `personal` |
| created_at / updated_at | timestamptz | 非空 |

索引：

- `personal_plans (user_id, start_at)`：日历/列表范围查询。
- `personal_plans (user_id, status)`：状态筛选。
- `users (lower(email))` 唯一。
- `refresh_tokens (user_id)`、`refresh_tokens (expires_at)`。

> 本期不建 `personal_plan_groups`、不建 `progress`、不建 `client_id`。二期加迁移，均为增量变更。

完整的 Up/Down DDL 见附录 A。

### 5.2 认证设计

**密码**

- bcrypt，cost 12（可配置）。
- 密码长度 8–72 字节（bcrypt 超过 72 字节会截断，必须显式限制）。
- 登录失败统一返回「邮箱或密码错误」，不区分账号是否存在。

**令牌**

| 令牌 | 形式 | 有效期 | 存储 |
| --- | --- | --- | --- |
| access token | JWT HS256 | 默认 15 分钟 | 客户端内存/安全存储 |
| refresh token | 32 字节随机数，base64url | 默认 30 天 | 服务端只存 SHA-256 哈希 |

JWT claims：`sub`（用户 UUID）、`iss`（`photstatt`）、`iat`、`exp`、`jti`、`typ=access`。校验时强制 `HS256`，拒绝其它算法。

**流程**

1. **注册**：规范化邮箱 → 校验 → bcrypt → 插入 users → 签发令牌。邮箱唯一冲突返回 409。
2. **登录**：按 `lower(email)` 查用户 → bcrypt 比对 → 签发 access + refresh。
3. **刷新**：哈希 refresh → 查找未撤销且未过期 → **事务内**撤销旧令牌并插入新令牌 → 返回新令牌对。旧令牌再次使用返回 401。
4. **登出**：哈希 refresh → 置 `revoked_at`；无论是否存在都返回 204，避免探测。

> access token 在登出后仍会在剩余有效期内可用（≤15 分钟），这是无状态 JWT 的取舍；本期接受，文档中写明。

### 5.3 个人计划业务规则

- 所有 repository 方法签名都带 `userID`，SQL 必须同时匹配 `id` 与 `user_id`；查不到统一 404，不区分「不存在」与「不属于你」。
- 创建/更新时：
  1. `title` trim 后校验 1–200 字符。
  2. `note` 校验 ≤2000 字符。
  3. 时间解析为 `time.Time` 后转 UTC，并 `Truncate(5 * time.Minute)`。
  4. 校验 `endAt > startAt`；不满足返回 400。
  5. `source` 强制 `personal`，忽略客户端传值。
- 列表：
  - `from`/`to` 为区间重叠语义：`end_at > from AND start_at < to`。
  - 默认按 `start_at ASC`，可切换 `createdAt` / `updatedAt`。
  - 分页默认 1 / 50，`pageSize` 上限 200。
  - `q` 对 title/note 做 `ILIKE`，长度 ≤100。
- 更新为部分更新：未传字段不变；`note: ""` 表示清空；重新校验时间对。
- 删除为硬删除，返回 204。
- 本期不对状态流转做限制，只校验枚举合法性；UI 只用「未开始 ↔ 已完成」的勾选，编辑表单可改四态。

### 5.4 迁移与种子

- 只用 goose 迁移；**禁止 AutoMigrate 作为生产建表手段**。
- 迁移文件：
  - `0001_create_users.sql`
  - `0002_create_refresh_tokens.sql`
  - `0003_create_personal_plans.sql`
- 每个文件必须有 `-- +goose Up` 与 `-- +goose Down`。
- `cmd/seed` 创建演示账号（幂等）：
  - 邮箱：`demo@photstatt.local`
  - 密码：`demo12345`
  - 附带 3 条示例个人计划（一条未开始、一条进行中、一条已完成）。
  - 生产环境拒绝执行（`APP_ENV=production` 时直接退出）。

---

## 6. API 契约

### 6.1 通用约定

| 项 | 约定 |
| --- | --- |
| Base URL | `http://<host>:8080/api/v1` |
| 健康检查 | `GET /healthz`（不在 `/api/v1` 下，已有） |
| 认证 | `Authorization: Bearer <accessToken>` |
| 请求/响应 | `application/json; charset=utf-8` |
| ID | UUID 字符串 |
| 时间 | RFC3339；响应统一 UTC（`Z`）；请求允许带 offset，服务端转 UTC 并向下取整到 5 分钟 |
| 成功响应 | 直接返回资源对象（不套 `data`）；创建返回 201 + `Location`；删除返回 204 |
| 列表 | `{ "items": [...], "page": 1, "pageSize": 50, "total": 0 }` |
| 错误 | `{ "error": { "code": "...", "message": "...", "details": [...], "requestId": "..." } }` |
| 风格 | 路径使用资源名词，动作用 HTTP 方法表达；不提供 `/createPlan` 这类 RPC 路径 |
| 版本 | 路径 `/v1`；v1 内只做增量变更 |

错误示例：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "请求参数不合法",
    "details": [
      { "field": "endAt", "message": "结束时间必须晚于开始时间" }
    ],
    "requestId": "6f1c2a4e-8f3b-4a7e-9c1d-2b5e7a9f0c31"
  }
}
```

### 6.2 端点总览

| # | Method | Path | 认证 | 说明 |
| --- | --- | --- | --- | --- |
| 1 | POST | `/auth/register` | 否 | 注册（受开关控制） |
| 2 | POST | `/auth/login` | 否 | 登录 |
| 3 | POST | `/auth/refresh` | 否 | 刷新令牌（轮换） |
| 4 | POST | `/auth/logout` | 否 | 登出（吊销 refresh） |
| 5 | GET | `/me` | 是 | 当前用户 |
| 6 | GET | `/meta` | 否 | 服务版本与服务器时间 |
| 7 | GET | `/me/personal-plans` | 是 | 个人计划列表/筛选/分页 |
| 8 | POST | `/me/personal-plans` | 是 | 新建个人计划 |
| 9 | GET | `/me/personal-plans/{planId}` | 是 | 个人计划详情 |
| 10 | PATCH | `/me/personal-plans/{planId}` | 是 | 部分更新 |
| 11 | DELETE | `/me/personal-plans/{planId}` | 是 | 删除 |

### 6.3 认证接口

#### 1. `POST /auth/register`

请求：

```json
{
  "email": "alice@example.com",
  "password": "correct-horse-battery",
  "displayName": "Alice"
}
```

成功 `201`：

```json
{
  "user": {
    "id": "0b7e...",
    "email": "alice@example.com",
    "displayName": "Alice",
    "createdAt": "2026-11-22T03:15:00Z"
  },
  "accessToken": "eyJ...",
  "refreshToken": "u7Y...",
  "expiresIn": 900
}
```

错误：`400 VALIDATION_ERROR`、`403 REGISTRATION_DISABLED`、`409 EMAIL_TAKEN`、`429 RATE_LIMITED`。

#### 2. `POST /auth/login`

请求：`{ "email": "...", "password": "..." }`

成功 `200`：与注册相同的 `AuthResponse`。

错误：`400 VALIDATION_ERROR`、`401 INVALID_CREDENTIALS`、`429 RATE_LIMITED`。

#### 3. `POST /auth/refresh`

请求：`{ "refreshToken": "..." }`

成功 `200`：

```json
{
  "accessToken": "eyJ...",
  "refreshToken": "k2P...",
  "expiresIn": 900
}
```

错误：`400 VALIDATION_ERROR`、`401 INVALID_REFRESH_TOKEN`。

#### 4. `POST /auth/logout`

请求：`{ "refreshToken": "..." }`

成功 `204`（无响应体）。令牌不存在也返回 204。

#### 5. `GET /me`

成功 `200`：

```json
{
  "id": "0b7e...",
  "email": "alice@example.com",
  "displayName": "Alice",
  "createdAt": "2026-11-22T03:15:00Z"
}
```

错误：`401 UNAUTHORIZED`。

#### 6. `GET /meta`

成功 `200`：

```json
{
  "name": "photstatt_api",
  "version": "0.1.0",
  "apiVersion": "v1",
  "serverTime": "2026-11-22T03:15:00Z"
}
```

> 该接口为 PRD 2.4 的「移动端绑定时校验版本」预留；本期移动端不调用。

### 6.4 个人计划接口

**资源对象 `PersonalPlan`**

```json
{
  "id": "9d2f...",
  "title": "写一期开发计划",
  "note": "覆盖登录与个人 Todo",
  "startAt": "2026-11-23T01:00:00Z",
  "endAt": "2026-11-23T02:00:00Z",
  "status": "not_started",
  "source": "personal",
  "createdAt": "2026-11-22T03:15:00Z",
  "updatedAt": "2026-11-22T03:15:00Z"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | enum | `not_started` / `in_progress` / `completed` / `cancelled` |
| `source` | enum | 本期固定 `personal`，只读 |
| `startAt` / `endAt` | date-time | UTC；5 分钟刻度；`endAt > startAt` |

#### 7. `GET /me/personal-plans`

Query：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `from` | date-time | 无 | 区间起点；与计划按重叠判断 |
| `to` | date-time | 无 | 区间终点（不含） |
| `status` | string | 无 | 逗号分隔，如 `not_started,completed` |
| `q` | string | 无 | 标题/备注模糊搜索，≤100 字符 |
| `sort` | enum | `startAt` | `startAt` / `createdAt` / `updatedAt` |
| `order` | enum | `asc` | `asc` / `desc` |
| `page` | int | `1` | ≥1 |
| `pageSize` | int | `50` | 1–200 |

成功 `200`：

```json
{
  "items": [ { "id": "9d2f...", "title": "写一期开发计划", "note": "", "startAt": "...", "endAt": "...", "status": "not_started", "source": "personal", "createdAt": "...", "updatedAt": "..." } ],
  "page": 1,
  "pageSize": 50,
  "total": 1
}
```

#### 8. `POST /me/personal-plans`

请求：

```json
{
  "title": "写一期开发计划",
  "note": "覆盖登录与个人 Todo",
  "startAt": "2026-11-23T09:00:00+08:00",
  "endAt": "2026-11-23T10:00:00+08:00",
  "status": "not_started"
}
```

- `title`、`startAt`、`endAt` 必填；`note`、`status` 可选（默认 `not_started`）。
- 服务端将时间转为 UTC 并向下取整到 5 分钟。
- 成功 `201`，`Location: /api/v1/me/personal-plans/{id}`，响应体为 `PersonalPlan`。

错误：`400 VALIDATION_ERROR`、`401 UNAUTHORIZED`。

#### 9. `GET /me/personal-plans/{planId}`

成功 `200` 返回 `PersonalPlan`；不存在或不属于当前用户：`404 NOT_FOUND`。

#### 10. `PATCH /me/personal-plans/{planId}`

请求（至少一个字段）：

```json
{
  "title": "写一期开发计划（修订）",
  "note": "",
  "startAt": "2026-11-23T09:05:00+08:00",
  "endAt": "2026-11-23T10:05:00+08:00",
  "status": "completed"
}
```

- 未传字段保持不变；`note: ""` 表示清空。
- 只传一个时间时，与库中另一个时间重新校验先后顺序。
- 成功 `200` 返回更新后的 `PersonalPlan`。
- 错误：`400 VALIDATION_ERROR`、`401 UNAUTHORIZED`、`404 NOT_FOUND`。

#### 11. `DELETE /me/personal-plans/{planId}`

- 成功 `204`，无响应体。
- 不存在或不属于当前用户：`404 NOT_FOUND`。
- 本期硬删除，无法恢复。

### 6.5 校验规则

| 字段 | 规则 |
| --- | --- |
| `email` | 基本邮箱格式；trim + 小写；≤254 字符 |
| `password` | 8–72 字节 |
| `displayName` | trim 后 1–50 字符 |
| `title` | trim 后 1–200 字符（按字符计，不按字节） |
| `note` | ≤2000 字符 |
| `startAt` / `endAt` | 合法 RFC3339；转 UTC 后取整 5 分钟；`endAt > startAt` |
| `status` | 四个枚举值之一 |
| `page` / `pageSize` | ≥1；`pageSize` ≤200 |
| `q` | ≤100 字符 |
| `from` / `to` | 合法 RFC3339；`from` 不得晚于 `to` |

5 分钟取整示例：

```text
输入 2026-11-23T09:07:31+08:00
→ UTC 2026-11-23T01:07:31Z
→ 向下取整 2026-11-23T01:05:00Z
```

### 6.6 错误码

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | 参数/时间/分页非法 |
| 401 | `UNAUTHORIZED` | 缺少或无效 access token |
| 401 | `INVALID_CREDENTIALS` | 邮箱或密码错误 |
| 401 | `INVALID_REFRESH_TOKEN` | refresh 不存在、已撤销、已过期 |
| 403 | `FORBIDDEN` | 通用无权限 |
| 403 | `REGISTRATION_DISABLED` | 注册开关关闭 |
| 404 | `NOT_FOUND` | 资源不存在或不属于当前用户 |
| 409 | `EMAIL_TAKEN` | 邮箱已注册 |
| 429 | `RATE_LIMITED` | 认证接口触发限流 |
| 500 | `INTERNAL_ERROR` | 未预期错误 |

### 6.7 curl 快速验收

```bash
BASE=http://localhost:8080/api/v1

# 注册（或登录已有账号）
curl -s -X POST "$BASE/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"correct-horse-battery","displayName":"Alice"}'

# 登录并取出 accessToken
TOKEN=$(curl -s -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@photstatt.local","password":"demo12345"}' \
  | jq -r '.accessToken')

# 新建
curl -s -X POST "$BASE/me/personal-plans" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"写一期开发计划","startAt":"2026-11-23T09:00:00+08:00","endAt":"2026-11-23T10:00:00+08:00"}'

# 列表
curl -s "$BASE/me/personal-plans?page=1&pageSize=50" \
  -H "Authorization: Bearer $TOKEN" | jq
```

---

## 7. Web 前端（`photstatt_vue`）

### 7.1 路由与页面

| 路由 | 页面 | 守卫 | 说明 |
| --- | --- | --- | --- |
| `/login` | `LoginView` | 已登录则跳 `/` | 校验本地账号 |
| `/register` | `RegisterView` | 已登录则跳 `/` | 本地 JSON 注册，成功后自动登录 |
| `/` | `TodoHomeView` | 未登录则跳 `/login?redirect=/` | Todo 首页 |

- 使用 `createWebHistory`，保留现有 router 实例。
- 守卫在 `router.beforeEach` 中读取 AuthStore；只做本地会话判断，不发网络请求。
- 登录/注册成功后跳转 `redirect` 或 `/`；登出后跳 `/login`。
- `App.vue` 改为 `<RouterView />` + 全局样式。
- 删除临时 `ScaffoldView.vue` 与 `scaffold` 路由（已确认）；`stores/counter.ts` 未被引用，另行确认后再清理。

---

## 8. 移动端（`photstatt_app`）

### 8.1 页面与导航

| 页面 | 说明 |
| --- | --- |
| `LoginPage` | 本地演示登录；未登录时作为根页面 |
| `TodoHomePage` | Todo 首页；已登录时作为根页面 |

- 新增根组件 `AuthGate`：监听 `AuthController`，`session == null` 显示 `LoginPage`，否则显示 `TodoHomePage`。
- 不做命名路由；登录/登出由 controller 通知根组件切换，避免额外导航复杂度。
- **此登录不是 PRD 6.9 的「绑定后端域名」**；本期移动端始终处于离线态，只做本地会话。
- 保留现有 `ThemeMode` 与明暗主题切换，把它从演示页移到 Todo 首页顶栏。
- `MaterialApp` 增加 `localizationsDelegates`、`supportedLocales`、`locale: Locale('zh', 'CN')`，保证日期选择器与 `intl` 中文格式。
- 启动时调用 `initializeDateFormatting('zh_CN')`（`intl/date_symbol_data_local.dart`），否则 `DateFormat` 的中文格式不可用。

---

## 9. 实验室验证切片：图像人机验证（仅实验室）

> 本节记录 `E:\vue-todolist` 实验室里的图像验证演示，**不属于 `photstatt_vue` 一期交付**。
> 项目库仍是一期本地账号（注册 + 登录）+ 本地 Todo，不接后端，也不包含 CAPTCHA / 人机验证实现。

### 9.1 定位与边界

| 项 | 状态 |
| --- | --- |
| 实验室 `E:\vue-todolist` | 已实现 `/phase1` 图像验证演示 |
| 项目库 `D:\Code\photstatt_vue` | 未实现，仍是一期脚手架 |
| UI 库 `photstatt-ui` / tarball | 未修改 |
| 后端 `photstatt_api` | 不在本机；没有真实发题/判题 |
| 第三方 CAPTCHA | 未接入 |
| 生产安全能力 | 无；演示答案保存在浏览器内存 |

定位：这是一次**交互与流程验证**，用于确认“失败触发、底部验证弹窗、一次性验证凭证、顶部结果提示”是否成立；不是一期的安全功能，也不是对外承诺。

### 9.2 实验室 `/phase1` 的当前行为

- 演示账号：`demo@photstatt.local` / `demo12345`。
- 非 demo 邮箱保持一期原有规则：合法邮箱 + 8 位以上密码可登录。
- demo 账号连续输错 2 次密码后，从下方滑入图像验证落地弹窗。
- 图像题为 3×3 九宫格，4 个类别（圆形 / 三角形 / 方形 / 星形），每次 3–4 张正确答案，位置随机。
- 题目文案跟随页面 `en / zh-CN`。
- 用户选择图片并点击“验证”：
  - **正确**：弹窗收起，**不自动登录**；发放一次性 ticket，顶部显示“验证通过，请输入密码后登录”，焦点回到密码框。
  - **错误**：弹窗保持打开并更换题目，顶部显示失败提示。
- 用户自行输入密码并点击“登录”：
  - ticket 被消费一次；密码正确则进入“我的计划”。
  - 密码错误则 ticket 作废，图像验证重新打开，必须重新做题。
- 连续选错 3 次进入短时限制，并提供“重置验证”按钮。
- `?captchaDebug=1` 显示“自动选择答案”调试按钮。

### 9.3 一次性 ticket 规则

这是本轮修复的核心。之前“图像验证通过后，密码错误仍可复用同一题”的问题，改为：

1. `verifyChallenge()` 只验证图像，验证成功后消费 challenge，并发放一次性 ticket。
2. ticket 默认 5 分钟过期。
3. `login()` 在检查密码之前先消费 ticket。
4. 密码错误时 ticket 已经作废；下次登录必须重新完成图像验证。
5. 重复使用同一 ticket 返回 `CHALLENGE_REQUIRED`。
6. ticket 只在浏览器内存中，属于演示实现；正式后端必须服务端保存、绑定账号/会话，并做限流与审计。

未来后端建议保持同样的语义：

```text
POST /api/v1/auth/challenge          # 发题
POST /api/v1/auth/challenge/verify   # 验证图像，返回一次性 ticket
POST /api/v1/auth/login              # 携带 verificationTicket；服务端消费后校验密码
```

### 9.4 UI 行为

- 底部验证弹窗：`ChallengeSheet.vue`
  - 从下方滑入，居中落地面板，最大高度 `min(92vh, 46rem)`。
  - 有遮罩、焦点管理、Tab 焦点循环、背景滚动锁定。
  - 验证完成前不可通过遮罩或 ESC 关闭。
- 顶部结果提示：
  - `top: var(--ui-space-4)`，不接触页面顶部。
  - 成功 / 失败 / 需要重新验证都使用顶部 toast。
  - 失败时 toast 位于底部弹窗之上，不被遮挡。
- 验证通过后不触发登录，必须由用户自行输入密码并提交。
- 无障碍替代路径（读屏/低视力用户）仍是 TODO；正式公开注册前必须补。

### 9.5 文件整体规划：实验室 CAPTCHA 切片（已实现）

#### 9.5.1 目录树

```text
E:\vue-todolist
├─ src
│  ├─ views
│  │  ├─ PhaseOneView.vue              # /phase1：本地登录 + Todo + 图像验证入口
│  │  └─ SecurityLabView.vue           # /security-lab：独立调试台（旧 challenge 直传流程）
│  ├─ components
│  │  ├─ captcha
│  │  │  ├─ ChallengeSheet.vue         # 底部滑入的验证落地弹窗
│  │  │  ├─ ImageChallenge.vue         # 3×3 纯展示九宫格
│  │  │  └─ __tests__/
│  │  │     └─ ImageChallenge.spec.ts
│  │  └─ phase-one
│  │     ├─ PhaseOneEditorDrawer.vue   # 一期计划编辑抽屉（原有一期功能）
│  │     └─ phase-one-copy.ts          # 一期中英文文案（含验证文案）
│  ├─ composables
│  │  └─ use-login-challenge.ts        # 取题、选择、加载状态、locale
│  ├─ services
│  │  └─ captcha
│  │     ├─ types.ts                    # challenge / ticket / auth 类型
│  │     ├─ categories.ts               # 4 个类别与中英文题目
│  │     ├─ svg-shapes.ts               # 生成 3×3 图形 SVG
│  │     ├─ mock-challenge-service.ts   # 发题、判题、TTL、尝试次数
│  │     ├─ mock-auth-service.ts        # 2 次失败、ticket、消费、限流
│  │     └─ __tests__/
│  │        ├─ mock-challenge-service.spec.ts
│  │        └─ mock-auth-service.spec.ts
│  ├─ router/index.ts                   # /security-lab 路由
│  └─ App.vue                           # 侧边栏“验证 / Security”导航
├─ e2e
│  ├─ phase-one.spec.ts                 # 一期完整 CAPTCHA 流程
│  └─ security-lab.spec.ts              # 独立实验台流程
└─ CAPTCHA_DEMO_PLAN.md                 # 实验室实现文档
```

> 这里只列与本切片相关的文件；实验室其余页面、UI 库、store 等沿用现有结构，不在本轮改动范围。
> 实验室的 `SecurityLabView.vue`、UI Kit、Motion、Tasks 等页面是验证台，**不进入 `photstatt_vue` 项目库**。

#### 9.5.2 每个文件的职责与写作内容

| 文件 | 功能 | 该写什么 | 不该写什么 |
| --- | --- | --- | --- |
| `services/captcha/types.ts` | 定义验证域契约 | `CaptchaCategory`、`CaptchaTile`、`CaptchaChallenge`、`ChallengeSelection`、`ChallengeResult`、`ChallengeVerificationResult`、`LoginRequest`、`LoginResult`、`ChallengeService`、`AuthService` | 不写 Vue、DOM、fetch、随机数、答案计算 |
| `services/captcha/categories.ts` | 类别与题目文案 | 4 个类别常量、中文标签、英文标签、`promptForCategory(category, locale)` | 不生成图片、不做随机、不判题 |
| `services/captcha/svg-shapes.ts` | 生成图形题素材 | 圆形/三角形/方形/星形的 SVG 变体、随机旋转/大小/颜色、返回 data URL | 不写类别文字、不写答案标记、不发网络请求 |
| `services/captcha/mock-challenge-service.ts` | 模拟服务端发题/判题 | 9 个 tile、3–4 个正确答案、`answerIds`、TTL、最多 3 次尝试、`verify`、`consume`、调试接口 | 不校验密码、不操作页面、不把 category 放进公开 challenge |
| `services/captcha/mock-auth-service.ts` | 模拟认证与验证凭证 | demo 密码规则、连续失败计数、`verifyChallenge` 发一次性 ticket、`login` 消费 ticket、密码错误作废、限流 | 不生成图片、不操作 DOM、不在客户端伪造“安全” |
| `composables/use-login-challenge.ts` | 页面验证状态 | `challenge`、`selectedTileIds`、`challengeLoading`、`challengeError`、`loadChallenge(purpose, locale)`、`toggleTile`、`replaceSelection`、`clearChallenge` | 不判题、不消费 ticket、不提交登录 |
| `components/captcha/ImageChallenge.vue` | 九宫格纯展示 | 3×3 布局、题目、选中态、`aria-pressed`、loading/error/expired 状态、locale、submitLabel、刷新/验证事件 | 不接服务、不接收 category/answer、不发请求 |
| `components/captcha/ChallengeSheet.vue` | 底部落地弹窗壳 | 从下方滑入、遮罩、居中面板、最大高度、焦点管理、Tab 循环、滚动锁定、`role="dialog"` | 不写验证逻辑、不取题、不判题 |
| `views/PhaseOneView.vue` | `/phase1` 编排层 | 登录表单、2 次失败触发、打开底部弹窗、验证通过后收窗并保留 ticket、密码错误后重开、顶部 toast、重置 | 不直接生成 SVG、不直接比较答案、不把业务逻辑塞进组件 |
| `components/phase-one/phase-one-copy.ts` | 一期文案 | 登录、验证、成功/失败、重置等中英文文案 | 不写状态、不写业务判断 |
| `router/index.ts` | 实验室路由 | 新增 `/security-lab` 路由 | 不写验证逻辑 |
| `App.vue` | 实验室壳层 | 侧边栏“验证 / Security”导航 | 不写验证流程 |
| `__tests__/*.spec.ts` | 服务与组件单测 | 发题/判题/TTL/重放/限流/2 次失败/ticket/选择/ARIA | 不依赖真实网络 |
| `e2e/phase-one.spec.ts` | 一期端到端 | 2 次失败、弹窗、通过不自动登录、密码错误后重开、选错换题 | 不使用真实后端/真实厂商 |
| `e2e/security-lab.spec.ts` | 实验台端到端 | 独立页面的验证流程 | 不替代一期流程 |

#### 9.5.3 依赖方向

```text
PhaseOneView.vue
├─ use-login-challenge.ts ──> ChallengeService（现在是 Mock，未来是 Http）
├─ MockAuthService ─────────> MockChallengeService
├─ ChallengeSheet.vue
│  └─ ImageChallenge.vue
└─ phase-one-copy.ts
```

硬规则：

1. `ImageChallenge.vue` 只依赖 `types.ts`，**不 import 任何 service**。
2. `ChallengeSheet.vue` 只负责弹窗壳，不 import service。
3. `MockAuthService` 只依赖 `ChallengeService` 接口，不依赖 Vue。
4. `PhaseOneView.vue` 负责编排，不直接生成 SVG、不直接比较答案。
5. `mock-*` 只用于实验室；项目库正式版应替换为 HTTP 实现。

#### 9.5.4 建议实现顺序

1. `types.ts` + `categories.ts`
2. `svg-shapes.ts`
3. `mock-challenge-service.ts` + 单测
4. `mock-auth-service.ts` + 单测
5. `use-login-challenge.ts`
6. `ImageChallenge.vue` + 单测
7. `ChallengeSheet.vue`
8. `PhaseOneView.vue` + 文案
9. `router` / `App.vue`
10. `e2e` / build / 回归

以上文件全部在 `E:\vue-todolist`；没有修改 `D:\Code\photstatt_vue` 的代码，也没有修改 `photstatt-ui` 或 tarball。

### 9.6 项目库 `photstatt_vue` 一期目标文件树（未来接入）

> 当前 `D:\Code\photstatt_vue` 仍是一期脚手架；下面的 tree 是**目标结构**，不是本轮已经创建的文件。
> 2026-11-29 起项目库进入一期实现；实验室代码仍只保留在 `E:\vue-todolist`，不进入项目。
>
> **项目库只保留三个页面：`/login`、`/register` 和 `/`。**
> 不包含 UI Kit、SecurityLab、Motion、Tasks、Insights、Settings、About、组件演示页或任何展示库页面；
> 这些页面只存在于 `E:\vue-todolist` 实验室，不进入项目交付。

#### 9.6.1 仓库级总览

```text
D:\Code
├─ photstatt_vue          # Web 前端（一期本地账号 + Todo；本项目）
├─ photstatt-ui           # UI 库 tarball 分发目录
├─ photstatt_api          # Go 后端（不在本机）
└─ photstatt_app          # Flutter 移动端（不在本机）
E:\vue-todolist           # UI 实验室 + 本轮 CAPTCHA 演示
```

#### 9.6.2 `photstatt_vue` 目标 tree

```text
D:\Code\photstatt_vue
├─ src
│  ├─ main.ts                         # [现有] 应用入口，挂载 Provider / Router
│  ├─ App.vue                         # [现有] 全局 Provider + RouterView
│  ├─ main.css                        # [现有] Tailwind 入口
│  ├─ router
│  │  └─ index.ts                     # [现有→一期改造] 只保留 /login、/register、/、守卫
│  ├─ views
│  │  ├─ LoginView.vue                # [一期待实现] 本地账号登录
│  │  ├─ RegisterView.vue             # [一期待实现] 本地 JSON 注册
│  │  └─ TodoHomeView.vue             # [一期待实现] 个人 Todo 首页
│  ├─ components
│  │  └─ todo
│  │     └─ TodoEditorDrawer.vue      # [一期待实现] 新建/编辑 Todo
│  ├─ stores
│  │  ├─ auth.ts                      # [一期待实现] 本地注册 / 登录 / 会话
│  │  └─ todo.ts                      # [一期待实现] Todo 状态与动作
│  ├─ repositories
│  │  ├─ account-repository.ts        # [一期] 本地账号仓储接口
│  │  ├─ local-account-repository.ts  # [一期] localStorage 账号 JSON
│  │  ├─ plan-repository.ts           # [一期] 仓储接口
│  │  ├─ local-plan-repository.ts     # [一期] localStorage 实现
│  │  └─ http-plan-repository.ts      # [二期] HTTP 实现
│  ├─ types
│  │  ├─ account.ts                   # [一期] 本地账号类型
│  │  └─ personal-plan.ts             # [一期] 领域类型
│  ├─ utils
│  │  ├─ password.ts                  # [一期] 演示用盐 + 密码摘要
│  │  ├─ session.ts                   # [一期] 会话安全读写
│  │  ├─ time.ts                      # [一期] 5 分钟刻度 / 时间格式化
│  │  └─ storage.ts                   # [可选] 安全读写 / schema 版本
│  └─ __tests__                       # [一期] 组件/壳层测试
├─ docs
│  ├─ phase-1-guide.md                # [现有] 一期实现指导
│  └─ lab-sync-guide.md               # [现有] 实验室能力同步
├─ phase-1-plan.md                    # [现有] 本文
└─ prd (1).md                         # [现有] 产品约束
```

说明：

- `ScaffoldView.vue` 已确认删除，路由替换为 `/login`、`/register`、`/`；`stores/counter.ts` 未被引用，待确认后再清理，不出现在目标 tree 中。
- **不新增 `/ui-kit`、`/security-lab`、`/motion`、`/tasks`、`/insights`、`/settings`、`/about` 等页面。**
- 图像验证相关文件不进入项目一期；若二期决定接入，它只作为 `LoginView` 的登录子模块，不单独成页。
- 实验室的 `SecurityLabView.vue`、`ImageChallenge.vue`、`ChallengeSheet.vue`、`mock-*` 等只作为验证参考，不直接搬进项目库。

#### 9.6.3 每个文件的职责与写作内容

| 文件 | 阶段 | 功能 | 该写什么 | 不该写什么 |
| --- | --- | --- | --- | --- |
| `src/main.ts` | 现有 | 应用启动 | 创建 app、Pinia、router、引入 UI 样式、桥接 `akTheme`、`router.isReady()` 后挂载 | 不写页面业务、不发请求 |
| `src/App.vue` | 现有 | 全局壳层 | `UiConfigProvider` / Message / Notification / RouterView；后续侧边栏和转场 | 不写登录/Todo/验证逻辑 |
| `src/router/index.ts` | 一期改造 | 路由与守卫 | `/login`、`/register`、`/`、`redirect`、`createWebHistory`、本地会话守卫 | 守卫里不发网络请求；不做权限业务 |
| `src/views/LoginView.vue` | 一期待实现 | 本地账号登录 | 邮箱/密码校验、登录按钮、错误提示、注册入口、演示账号说明；二期接真实验证时接 `ChallengeSheet` | 不直接读写 localStorage；不直接比较图像答案 |
| `src/views/RegisterView.vue` | 一期待实现 | 本地 JSON 注册 | 显示名/邮箱/密码/确认密码、校验、提交、登录入口；成功后自动登录 | 不直接读写 localStorage；不发请求；不把密码明文写入存储 |
| `src/views/TodoHomeView.vue` | 一期待实现 | Todo 首页 | 列表、完成/删除、空状态、打开编辑抽屉、退出登录 | 不直接读写 localStorage；不拼 HTTP |
| `src/components/todo/TodoEditorDrawer.vue` | 一期待实现 | 新建/编辑 Todo | 表单、时间选择、状态选择、校验、提交事件 | 不写仓储、不写全局状态 |
| `src/stores/auth.ts` | 一期待实现 | 会话与本地账号状态 | `session`、`register`、`login`、`logout`、恢复本地会话、演示账号种子；二期对接真实 `/auth/register`、`/auth/login` | 不直接读写 localStorage；不生成图片题、不判图、不存答案 |
| `src/stores/todo.ts` | 一期待实现 | Todo 状态 | 加载、创建、更新、删除、勾选完成；只依赖 `PlanRepository` | 不直接访问 localStorage；不依赖页面组件 |
| `src/repositories/account-repository.ts` | 一期 | 本地账号仓储接口 | `findByEmail/create/list`，返回 `Promise` | 不写哈希、不写 UI、不发请求 |
| `src/repositories/local-account-repository.ts` | 一期 | 本地账号实现 | `photstatt.phase1.accounts.v1`、schema 版本、邮箱唯一、损坏数据降级 | 不写会话、不写 Todo、不写页面 |
| `src/repositories/plan-repository.ts` | 一期 | 仓储接口 | `list/get/create/update/remove`，返回 `Promise` | 不写具体存储实现 |
| `src/repositories/local-plan-repository.ts` | 一期 | 本地实现 | localStorage 键、schema 版本、数据校验、损坏数据降级 | 不写 UI；不写 HTTP |
| `src/repositories/http-plan-repository.ts` | 二期 | HTTP 实现 | 调用后端 CRUD、时间 RFC3339 转换、错误映射 | 不写页面逻辑 |
| `src/types/account.ts` | 一期 | 本地账号模型 | `LocalAccount`、`RegisterInput`、`Session` | 不放 UI 状态、不放明文密码 |
| `src/types/personal-plan.ts` | 一期 | 领域模型 | `PersonalPlan`、`PersonalPlanInput`、`PlanStatus` | 不放 UI 状态、不放验证答案 |
| `src/utils/password.ts` | 一期 | 演示密码摘要 | 随机盐、`digestPassword`、`verifyPassword`；明确标注仅演示 | 不声称生产级安全、不发请求 |
| `src/utils/session.ts` | 一期 | 会话读写 | 安全读写 `photstatt.phase1.session.v1`，损坏数据返回 `null` | 不写账号、不写 Todo |
| `src/utils/time.ts` | 一期 | 时间工具 | 5 分钟取整、默认区间、合法性校验、格式化 | 不写业务请求 |
| `src/utils/storage.ts` | 可选 | 存储工具 | 安全读写、schema 版本、异常降级 | 不写页面逻辑 |
| `src/__tests__/App.spec.ts` | 现有 | 壳层测试 | 应用壳层可挂载 | 不测真实网络 |

> 项目一期不创建 CAPTCHA 相关文件。若二期决定把实验室图像验证搬进项目，只允许作为 `LoginView` 的登录子模块（如 `components/captcha/*`、`composables/use-login-challenge.ts`），不得新增独立验证页面或展示页。

#### 9.6.4 实验室文件 → 项目库文件的映射（仅二期接入登录验证时参考）

> 项目一期不创建这些文件；这里只说明如果二期把图像验证搬进项目，应该落在哪里。
> 实验室的 `/security-lab` 不进入项目，也不新增独立验证页面。

| 实验室 | 项目库落点 | 处理方式 |
| --- | --- | --- |
| `views/PhaseOneView.vue` 的登录/验证编排 | `views/LoginView.vue` + `composables/use-login-challenge.ts` | 拆成登录页 + 登录子模块 |
| `services/captcha/mock-challenge-service.ts` | `services/captcha/http-challenge-service.ts` | 用 HTTP 实现替换 mock |
| `services/captcha/mock-auth-service.ts` | `stores/auth.ts` + 真实 `/auth/login` | 真实服务端返回失败计数/验证要求 |
| `components/captcha/ImageChallenge.vue` | `components/captcha/ImageChallenge.vue` | 只作为 LoginView 子组件 |
| `components/captcha/ChallengeSheet.vue` | `components/captcha/ChallengeSheet.vue` | 只作为 LoginView 子组件 |
| `composables/use-login-challenge.ts` | `composables/use-login-challenge.ts` | 改注入 `HttpChallengeService` |
| `e2e/phase-one.spec.ts` | `e2e/login-captcha.spec.ts` | 按项目路由和文案调整 |
| `CAPTCHA_DEMO_PLAN.md` | `docs/captcha-integration.md` | 作为接入记录/决策文档 |

#### 9.6.5 写作与分层规则

1. **View 只做编排**：页面负责组合组件和调用 composable/store，不直接生成图片、不比较答案、不读写 localStorage。
2. **Component 只做展示**：`ImageChallenge` / `ChallengeSheet` 不 import service，不接触 category/answer。
3. **Composable 管状态机**：取题、选择、加载、错误、ticket 展示状态；不直接发登录请求。
4. **Service 管协议**：发题/判题/错误码/超时；不依赖 Vue。
5. **Store 管应用状态**：会话和 Todo；不把图像答案写进 store。
6. **Repository 管数据访问**：localStorage 或 HTTP；页面和 store 只依赖接口。
7. **Mock 不进生产**：`mock-*` 只用于实验室或显式 demo flag；正式构建使用 HTTP 实现。
8. **UI 库不绑厂商**：验证组件放业务组件目录，不放进 `photstatt-ui` 的公共导出，除非有第二个真实页面复用。
9. **项目只保留三个页面**：`/login`（`LoginView`）、`/register`（`RegisterView`）和 `/`（`TodoHomeView`）。不复制实验室的 UI Kit、SecurityLab、Motion、Tasks、Insights、Settings、About 或任何组件演示页。
10. **CAPTCHA 不是独立页面**：若二期接入，它只是 LoginView 的登录子模块，不新增 `/security-lab`、`/captcha` 之类页面。

### 9.6.6 项目页面边界

| 路由 | 页面 | 是否进入项目 |
| --- | --- | --- |
| `/login` | `LoginView` | 是 |
| `/register` | `RegisterView` | 是 |
| `/` | `TodoHomeView` | 是 |
| `/ui-kit` | 组件实验台 | 否，仅实验室 |
| `/security-lab` | 图像验证实验台 | 否，仅实验室 |
| `/motion` | 动效实验台 | 否，仅实验室 |
| `/tasks` | 任务验证页 | 否，仅实验室 |
| `/insights` | 统计验证页 | 否，仅实验室 |
| `/settings` | 设置验证页 | 否，仅实验室 |
| `/about` | 实验室说明页 | 否，仅实验室 |
| `/phase1` | 实验室一期完整验证页 | 否，仅实验室；项目用 `/login` + `/` |

### 9.7 验证结果

- `npm run type-check`：通过。
- `npm run test:unit -- --run`：35 个测试文件、219 个测试通过。
- `npm run build`：通过。
- `npm run test:e2e`：84 个 Playwright 测试通过。
- `npm run test:e2e:types`：通过。
- 目标文件 ESLint / Oxlint：通过。

e2e 已覆盖：

- 2 次失败后出现底部验证弹窗。
- 验证通过后弹窗收起，但页面仍停在登录页，不自动登录。
- 用户输入密码后才进入“我的计划”。
- 密码错误后 ticket 作废，图像验证重新弹出。
- 图像选错后更换题目。
- 中英文文案跟随页面 locale。

### 9.8 与正式二期的衔接

- 当前 `/phase1` 仍是本地演示，不调用后端。
- `MockChallengeService` / `MockAuthService` 只用于实验室；正式版应替换为 HTTP 实现。
- 正式后端需要：发题、判题、ticket 签发/消费、TTL、尝试次数、按 IP/账号限流、审计。
- 注册、找回密码、移动端 Flutter、无障碍替代路径均未实现。
- `/security-lab` 仍是独立调试台，仍使用旧的 `challenge` 直传流程；本节的 ticket 流程只落在 `/phase1`。
- 正式公开注册前必须补无障碍替代路径，不能只提供图像题。

### 9.9 本地运行

```powershell
cd E:\vue-todolist
npm run dev
```

打开：

```text
http://localhost:5173/phase1
http://localhost:5173/phase1?captchaDebug=1
```

---

## 附录 A：常用命令

### 后端

```bash
cd photstatt_api

# 首次
cp .env.example .env
# 在 .env 中设置 JWT_SECRET
openssl rand -base64 48
make db-docker          # 或 make db-up
make migrate-up
make seed

# 开发
make dev                # air 热重载
make test               # 单元
make test-integration   # 需 TEST_DATABASE_URL

# 验收
curl -s http://localhost:8080/healthz | jq
curl -s http://localhost:8080/api/v1/meta | jq
```

### Web

```bash
cd photstatt_vue
npm install
npm run dev
npm run type-check
npm run lint
npm run test:unit -- --run
npm run build
```

### 移动端

```bash
cd photstatt_app
flutter pub get
flutter analyze
flutter test
flutter run -d macos       # 或 chrome / iOS 模拟器 / Android 模拟器
```
