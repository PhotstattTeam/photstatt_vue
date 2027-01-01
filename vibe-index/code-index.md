# Vibe Code Index

> 由 `npm run index:gen`（`vibe-index/generate-code-index.mjs`）离线扫描 `src/` 自动生成，请勿手工编辑。
> 收录业务源码 **92** 个（`.vue` 41 / `.ts` 49 / `.css` 2，共 21274 行，不含 `__tests__`）。

## Agent 读取指南

- 定位文件前先查本表，缩小到具体文件后再打开源码。
- 读取 `.vue` 文件时按表中行号分段传入 `StartLine` / `EndLine`：只改内部逻辑且不改模板绑定时只读 `script` 段；涉及模板绑定、事件或结构联动时补读 `template` 段；只调样式时读 `style` 段。
- 新增/删除业务文件或大幅调整 `.vue` 分段行号后，执行 `npm run index:gen` 刷新索引；执行 `npm run index:check` 可校验索引是否过期。

## 入口与根组件

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/App.vue` | 应用根壳层：主题 Provider、侧边栏与转场 | 323 (script:1-191, template:193-296, style:298-323) |
| `src/main.css` | 应用全局样式入口、Tailwind 主题桥接、画布底色与滚动条修复 | 107 (style) |
| `src/main.ts` | 应用入口：样式桥接、主题预同步与延迟挂载 | 66 (无显式导出) |

## 页面视图 (src/views)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/views/docs.vue` | 帮助文档中心：目录、列表、阅读与权限校验 | 731 (script:1-476, template:478-694, style:696-731) |
| `src/views/ForbiddenView.vue` | 通用 403 无访问权限状态页面 | 38 (script:1-17, template:19-38) |
| `src/views/FriendsView.vue` | 友情链接展示页面：站点标准页头与友链卡片网格 | 48 (script:1-27, template:29-48) |
| `src/views/InsightsView.vue` | 数据统计页与个人计划指标展示 | 671 (script:1-180, template:182-642, style:644-671) |
| `src/views/LoginView.vue` | 本地账号登录页：校验表单、失败 2 次后触发人机验证并完成登录跳转 | 256 (script:1-160, template:162-256) |
| `src/views/NavigationView.vue` | 站点导航页面：分类陈列、检索与快捷跳转 | 255 (script:1-142, template:144-245, style:247-255) |
| `src/views/RegisterView.vue` | 本地账号注册页：表单校验通过后触发人机验证，验证通过自动消费一次性 ticket 完成注册并登录 | 270 (script:1-170, template:172-270) |
| `src/views/TodoHomeView.vue` | 个人计划主页：编排列表/工作日历/甘特图三视图、计划组管理、多维筛选与抽屉交互 | 1422 (script:1-854, template:856-1397, style:1399-1422) |

## 业务与通用组件 (src/components)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/components/captcha/CaptchaDialog.vue` | 人机验证通用弹窗封装：组合 ChallengeSheet 与 ImageChallenge，统一处理失败提示与重置限流 | 92 (script:1-65, template:67-92) |
| `src/components/captcha/ChallengeSheet.vue` | 底部滑入人机验证落地弹窗：背景滚动锁定、Tab 焦点循环、禁止遮罩/ESC 跳过 | 344 (script:1-246, template:248-300, style:302-344) |
| `src/components/captcha/ImageChallenge.vue` | 纯展示 3×3 九宫格人机验证组件 | 295 (script:1-129, template:131-295) |
| `src/components/common/AccountMenu.vue` | 侧边栏与顶栏账号菜单及角色标识组件 | 207 (script:1-94, template:96-195, style:197-207) |
| `src/components/common/AppPage.vue` | 标准应用页面壳层与统一页头（eyebrow / 主标题 / 说明 / 返回链接或操作插槽） | 63 (script:1-22, template:24-63) |
| `src/components/common/AppSidebarNav.vue` | 侧边栏应用菜单导航组件：独立承载 useHoverFrame 以确保随侧边栏挂载与卸载重新绑定尺寸监听 | 67 (script:1-34, template:36-60, style:62-67) |
| `src/components/common/AuthCardLayout.vue` | 认证页共享居中卡片外壳（供登录页与注册页复用） | 50 (script:1-17, template:19-44, style:46-50) |
| `src/components/common/link.vue` | 通用超链接导航条组件 | 95 (script:1-63, template:65-95) |
| `src/components/common/RouterErrorNotifier.vue` | 路由懒加载失败全局提示组件：挂载于 UiMessageProvider 内监听 router.onError 并给出可见反馈 | 28 (script:1-24, template:26-28) |
| `src/components/common/StateCharacterCard.vue` | 带柔光氛围与破框效果的透明人物状态容器 | 174 (script:1-51, template:53-111, style:113-174) |
| `src/components/common/ThemeSwitcher.vue` | 三态外观主题切换控件（浅色/深色/系统） | 72 (script:1-30, template:32-45, style:47-72) |
| `src/components/docs/DocArticleReader.vue` | 单篇 Markdown 帮助文档阅读器与导航 | 328 (script:1-93, template:95-169, style:171-328) |
| `src/components/docs/DocCard.vue` | 大图标形态的单篇帮助文档陈列卡片 | 96 (script:1-28, template:30-82, style:84-96) |
| `src/components/docs/DocCoverArtwork.vue` | 文档封面渲染组件，支持外图与内置几何封面 | 229 (script:1-45, template:47-176, style:178-229) |
| `src/components/docs/DocMetaBar.vue` | 帮助文档发布日期与字数元数据栏（供 DocCard 与 DocArticleReader 复用） | 62 (script:1-21, template:23-62) |
| `src/components/docs/DocSidebar.vue` | 文档中心左侧可折叠目录树与移动端折叠栏 | 278 (script:1-119, template:121-263, style:265-278) |
| `src/components/docs/DocToc.vue` | 文章右侧「本页面索引」大纲导航：按标题层级缩进、滚动高亮与点击锚点平滑跳转 | 266 (script:1-180, template:182-253, style:255-266) |
| `src/components/friends/FriendLinkCard.vue` | 单条友情链接居中竖排展示卡片 | 107 (script:1-56, template:58-107) |
| `src/components/navigation/NavigationLinkCard.vue` | 单条导航链接展示卡片组件 | 172 (script:1-57, template:59-172) |
| `src/components/todo/PersonalCalendarView.vue` | 个人工作日历视图：支持月（按天）、周（按小时）、日（5 分钟刻度）三视图与空白时段新建 | 470 (script:1-175, template:177-470) |
| `src/components/todo/PersonalGanttView.vue` | 个人甘特图视图：按计划组分组展示时间排布、冲突标注与个人计划拖拽改期（项目计划禁止拖动改期并给出提示） | 606 (script:1-423, template:425-606) |
| `src/components/todo/PlanGroupHeader.vue` | 计划列表视图与甘特图共享的分组折叠头与虚拟项目计划组排序操作 | 81 (script:1-29, template:31-81) |
| `src/components/todo/PlanGroupManager.vue` | 个人计划组管理弹窗：支持自建计划组的新增、重命名、上下排序与删除 | 452 (script:1-267, template:269-452) |
| `src/components/todo/PlanImageAttachments.vue` | 计划图片附件容器：包裹描述输入框，支持本地选图、拖拽、粘贴压缩、外链添加与 UiImagePreview 大图预览 | 481 (script:1-304, template:306-481) |
| `src/components/todo/PlanInlineTaskList.vue` | 计划行内展开子任务列表组件：默认预览前 5 项，支持勾选完成与三态循环切换 | 188 (script:1-77, template:79-188) |
| `src/components/todo/PlanMetaTagList.vue` | 计划状态、延期/临近截止预警、附图数量与自定义标签统一展示条 | 48 (script:1-33, template:35-48) |
| `src/components/todo/PlanSourceBadge.vue` | 计划来源徽标：以颜色、图标与文字同时区分“个人自建”与“项目分配” | 80 (script:1-43, template:45-80) |
| `src/components/todo/PlanTagBadge.vue` | 支持自定义颜色的计划标签展示组件 | 170 (script:1-71, template:73-137, style:139-170) |
| `src/components/todo/PlanTagEditor.vue` | 计划自定义彩色标签编辑器：已选标签管理、调色、自定义输入与快捷/历史复用 | 326 (script:1-195, template:197-315, style:317-326) |
| `src/components/todo/PlanTaskEditor.vue` | 计划任务编辑器：支持任务增删改、三态切换、排序、可选负责人与 5 分钟刻度截止时间 | 431 (script:1-233, template:235-431) |
| `src/components/todo/ScheduleToolbar.vue` | 日历与甘特图共享的顶部周期导航与视图切换工具栏 | 48 (script:1-21, template:23-48) |
| `src/components/todo/TodoEditorDrawer.vue` | 个人计划新建与编辑抽屉：负责表单校验、计划组、进度联动、任务编辑、标签附图与项目计划只读边界 | 1099 (script:1-794, template:796-1099) |

## 状态管理 (src/stores)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/stores/auth.ts` | 前端认证状态、会话持久化与系统角色管理 | 267 (exports: AuthError, AuthStoreDependencies, createAuthStore, useAuthStore) |
| `src/stores/theme.ts` | 全局外观主题状态管理：三态切换与持久化 | 49 (exports: ThemeStoreDependencies, createThemeStore, useThemeStore) |
| `src/stores/todo.ts` | 个人计划与个人计划组前端状态管理：负责加载、增删改、完成勾选、计划组排序与多账号隔离 | 602 (exports: TodoStoreDependencies, LoadPlansOptions, createTodoStore, useTodoStore) |

## 组合式函数 (src/composables)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/composables/use-captcha-challenge.ts` | 页面级人机验证交互编排 Composable：串联题库发题、一次性 ticket、30 秒限流倒计时与 DEV 调试辅助 | 501 (exports: UseCaptchaChallengeOptions, CaptchaFailureNotice, getCaptchaFailureNotice, useCaptchaChallenge, CaptchaChallengeController) |
| `src/composables/use-live-clock.ts` | 随时间推移与页面切回前台自动刷新当前时间戳的组合式函数 | 114 (exports: useLiveClock) |
| `src/composables/use-schedule-navigation.ts` | 个人工作日历与个人甘特图共享的周期视图导航 Composable | 51 (exports: UseScheduleNavigationOptions, useScheduleNavigation) |

## 仓储层 (src/repositories)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/repositories/account-repository.ts` | 定义账号仓储抽象接口与统一异常类 | 29 (exports: AccountErrorCode, AccountRepositoryError, AccountRepository) |
| `src/repositories/docs-repository.ts` | 帮助文档仓储抽象接口与统一异常类 | 33 (exports: DocsRepositoryErrorCode, DocsAccessContext, DocsRepositoryError, DocsRepository) |
| `src/repositories/local-account-repository.ts` | 本地 JSON 账号表仓储与内置账号初始化 | 266 (exports: ACCOUNTS_STORAGE_KEY, ACCOUNTS_STORAGE_VERSION, DEMO_ACCOUNT_PASSWORD, DEMO_ACCOUNT, ADMIN_ACCOUNT, LocalAccountRepositoryOptions (+1)) |
| `src/repositories/local-docs-repository.ts` | 本地 Markdown 帮助文档扫描与权限过滤仓储 | 132 (exports: DOC_ASSETS, LocalDocsRepositoryOptions, loadArticlesFromMarkdownFiles, LocalDocsRepository, localDocsRepository) |
| `src/repositories/local-plan-group-repository.ts` | 按邮箱隔离的本地个人计划组仓储实现 | 356 (exports: PLAN_GROUPS_STORAGE_KEY_PREFIX, PLAN_GROUPS_STORAGE_VERSION, LocalPlanGroupRepositoryOptions, LocalPlanGroupRepository) |
| `src/repositories/local-plan-repository.ts` | 按邮箱隔离的本地个人计划仓储实现 | 586 (exports: PLANS_STORAGE_KEY_PREFIX, PLANS_STORAGE_VERSION, LocalPlanRepositoryOptions, LocalPlanRepository, MAX_PLAN_TITLE_LENGTH, MAX_PLAN_NOTE_LENGTH) |
| `src/repositories/plan-repository.ts` | 个人计划与个人计划组仓储抽象接口及统一异常类 | 69 (exports: PlanRepositoryErrorCode, PlanRepositoryError, PlanRepository, PlanGroupRepositoryErrorCode, PlanGroupRepositoryError, PlanGroupRepository) |

## 领域服务 (src/services)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/services/captcha/captcha-gate.ts` | 人机验证门控服务：登录失败计数与限流锁持久化（localStorage）、客户端全局+邮箱双轨触发、一次性 ticket（绑定场景与邮箱） | 500 (exports: CAPTCHA_GATE_STORAGE_KEY, LOGIN_CHALLENGE_THRESHOLD, MAX_CONSECUTIVE_CHALLENGE_FAILURES, RATE_LIMIT_LOCK_MS, FAILURE_WINDOW_MS, TICKET_TTL_MS (+2)) |
| `src/services/captcha/index.ts` | 人机验证服务统一出口与默认实例 | 16 (exports: captchaChallengeService, captchaGateService) |
| `src/services/captcha/manifest-challenge-service.ts` | 基于 public/captcha/manifest.json 的动态 key/value 图像验证服务（MVP 本地实现） | 298 (exports: ManifestChallengeServiceOptions, ManifestChallengeService) |
| `src/services/captcha/manifest-loader.ts` | 人机验证静态图片清单加载与 Schema 校验 | 220 (exports: CAPTCHA_MANIFEST_VERSION, CAPTCHA_GRID_SIZE, MIN_CAPTCHA_CATEGORIES, DEFAULT_CAPTCHA_DIR, DEFAULT_MANIFEST_FILENAME, LoadCaptchaManifestOptions (+3)) |
| `src/services/captcha/types.ts` | 人机验证领域类型与服务契约（MVP 本地演示，二期替换为后端 HTTP 实现） | 90 (exports: ChallengePurpose, CaptchaCategoryConfig, CaptchaManifestItem, CaptchaManifest, CaptchaTile, CaptchaChallenge (+7)) |

## 路由与守卫 (src/router)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/router/index.ts` | 前端路由表、登录守卫与角色权限拦截 | 219 (exports: HOME_ROUTE_NAME, RouteAccessSubject, resolveAccessRedirect, routes, createAppRouter) |
| `src/router/redirect.ts` | 校验登录与注册完成后的站内跳转目标，防止开放重定向到外部链接或认证页回环 | 52 (exports: resolveSafeRedirect, withRedirectQuery) |

## 类型定义 (src/types)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/types/Account.ts` | 账号、会话与系统角色类型定义 | 74 (exports: SYSTEM_ROLES, SystemRole, SYSTEM_ROLE_LABELS, isSystemRole, PRESET_ADMIN_EMAIL, resolveSystemRole (+5)) |
| `src/types/Docs.ts` | 帮助文档分类、可见性与实体类型定义 | 62 (exports: DOC_CATEGORY_IDS, DocCategoryId, isDocCategoryId, DOC_VISIBILITIES, DocVisibility, isDocVisibility (+4)) |
| `src/types/Friends.ts` | 友情链接站点实体与展示状态类型定义 | 20 (exports: FRIEND_LINK_STATES, FriendLinkState, FriendLinkItem) |
| `src/types/Navigation.ts` | 导航页面分类、链接与分组类型定义 | 66 (exports: NAVIGATION_LINK_KINDS, NavigationLinkKind, NAVIGATION_LINK_KIND_LABELS, NavigationBadgeType, NavigationCategory, NavigationLinkItem (+3)) |
| `src/types/router.ts` | 扩展 Vue Router 的路由元信息类型 | 23 (exports: RouteLayout) |
| `src/types/TodoConstant.ts` | 个人计划状态、来源、计划组、任务、标签、图片与项目计划视图模型类型定义 | 237 (exports: PLAN_STATUSES, PlanStatus, PLAN_STATUS_LABELS, PlanStatusTagType, PLAN_STATUS_TAG_TYPES, PLAN_SOURCES (+35)) |

## 工具函数 (src/utils)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/utils/account-rules.ts` | 账号邮箱、密码与显示名的统一格式常量、校验函数与表单规则 | 97 (exports: MAX_EMAIL_LENGTH, MAX_DISPLAY_NAME_LENGTH, BASIC_EMAIL_PATTERN, normalizeEmail, countCodePoints, isValidEmail (+4)) |
| `src/utils/docs.ts` | 帮助文档字数统计、排序、筛选与相邻篇工具 | 98 (exports: AdjacentDocArticles, countTextWords, countArticleWords, sortDocArticles, filterDocArticlesByCategory, getAdjacentDocArticles (+1)) |
| `src/utils/friends.ts` | 友情链接地址安全校验与排序纯函数 | 33 (exports: isSafeFriendHref, isSafeFriendAvatar, resolveFriendLinkState, sortFriendLinks) |
| `src/utils/markdown.ts` | Markdown 解析、图片映射与安全渲染工具 | 568 (exports: ParsedFrontmatter, DocAssetResolveOptions, MarkdownHeading, RenderedMarkdownResult, parseFrontmatter, resolveDocAssetUrl (+5)) |
| `src/utils/navigation.ts` | 导航链接安全校验、检索、分组与统计纯函数 | 180 (exports: isSafeInternalRoute, isSafeNavigationHref, resolveNavigationLinkKind, formatNavigationDestination, canAccessNavigationLink, hasActiveNavigationFilter (+5)) |
| `src/utils/password.ts` | 一期本地演示用密码长度校验与轻量摘要工具（非生产级密码哈希） | 45 (exports: PASSWORD_MIN_BYTES, PASSWORD_MAX_BYTES, isPasswordLengthValid, createPasswordSalt, digestPassword, verifyPassword) |
| `src/utils/plan-filter.ts` | 个人计划多维筛选、虚拟项目计划组聚合与本地分组偏好工具 | 548 (exports: GROUP_PREFS_STORAGE_KEY_PREFIX, GROUP_PREFS_STORAGE_VERSION, WORKSPACE_FILTER_STORAGE_KEY_PREFIX, WORKSPACE_FILTER_STORAGE_VERSION, WorkspaceFilterState, DEFAULT_WORKSPACE_FILTER_STATE (+23)) |
| `src/utils/plan-insights.ts` | 个人计划统计与时间分布纯函数 | 472 (exports: PlanSummary, PlanTimeInsights, PlanStatusInsight, PlanInsightItem, PlanTaskInsights, PlanGroupInsight (+13)) |
| `src/utils/plan-schedule-layout.ts` | 个人工作日历与个人甘特图统一时间轴布局、刻度吸附、冲突检测与悬浮提示纯函数 | 752 (exports: ScheduleViewMode, CALENDAR_VIEW_MODE_LABELS, GANTT_ZOOM_MODE_LABELS, WEEKDAY_LABELS, resolveSchedulePlanVisualClasses, formatWeekEventTimeLabel (+25)) |
| `src/utils/plan-urgency.ts` | 个人计划逾期与临近截止紧急度判定工具 | 78 (exports: DEADLINE_SOON_WINDOW_MS, PlanUrgency, PlanUrgencyCounts, getPlanUrgency, getHighestPlanUrgency, countUrgentPlans (+1)) |
| `src/utils/plan.ts` | 个人计划字段清洗、标签、图片、任务与进度联动工具 | 746 (exports: ACCEPTED_PLAN_IMAGE_ACCEPT, MAX_PLAN_IMAGE_DATA_URL_LENGTH, PlanImageErrorCode, PlanImageError, isRecord, createPlanAssetId (+29)) |
| `src/utils/scroll-lock.ts` | 视口滚动锁定工具：以引用计数同步锁定并还原 html 与 body 的 overflow | 49 (exports: acquireScrollLock, releaseScrollLock) |
| `src/utils/session.ts` | 本地演示会话读写与角色补全工具 | 92 (exports: SESSION_STORAGE_KEY, readSession, writeSession, clearSession) |
| `src/utils/state-artwork.ts` | 状态人物插画目录与六种页面状态映射 | 111 (exports: STATE_ARTWORK_KEYS, StateArtworkKey, StateArtworkTone, StateArtworkMeta, ResolvedStateArtwork, STATE_ARTWORKS (+2)) |
| `src/utils/storage.ts` | 通用运行时守卫、本地存储访问与基础排序工具 | 57 (exports: isPlainRecord, createPrefixedId, sortPinnedFirst, resolveDefaultStorage, resolveSessionStorage, buildScopedStorageKey (+1)) |
| `src/utils/text.ts` | 检索关键词分词纯函数：按任意空白拆分并转为小写词条数组 | 11 (exports: tokenizeKeyword) |
| `src/utils/theme.ts` | 本地主题偏好读写、规范化与生效主题解析 | 101 (exports: THEME_MODES, ThemeMode, ResolvedTheme, DEFAULT_THEME_MODE, THEME_STORAGE_KEY, THEME_MODE_LABELS (+6)) |
| `src/utils/time.ts` | 纯时间刻度计算、半开区间重叠判定与本地日期格式化工具 | 125 (exports: FIVE_MINUTES_MS, ONE_HOUR_MS, ONE_DAY_MS, MAX_VALID_DATE_MS, isValidTimestamp, floorToFiveMinutes (+10)) |
| `src/utils/url.ts` | 前端 URL 协议白名单校验与站点基础路径规范化工具 | 61 (exports: hasAsciiControlChars, normalizeBaseUrl, isSafeHttpUrl, isSafeRootRelativePath, isSafeRasterDataImageUrl, resolveAppAssetPath) |

## 静态内容配置 (src/content)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/content/docs/categories.ts` | 帮助文档目录分类配置 | 19 (exports: DOC_CATEGORIES) |
| `src/content/friends/links.ts` | 友情链接站点集中配置数组 | 38 (exports: FRIEND_LINKS) |
| `src/content/navigation/links.ts` | 导航页分类与链接集中配置清单 | 104 (exports: NAVIGATION_CATEGORIES, NAVIGATION_LINKS) |

## 样式入口 (src/styles)

| 文件 | 职责 | 行数 / 分段或导出 |
| --- | --- | --- |
| `src/styles/theme-overrides.css` | 应用层主题微调入口，核心主题已回迁至组件库 | 265 (style) |
