# photstatt_vue 全量代码审查与核实清单

> 生成时间：2026-12-28
> 审查方式：全量只读静态检查 + 运行基线命令（未修改任何业务代码、配置或测试文件）
> 用途：每条问题前配有 `- [ ]` 复选框，核实确认后可逐项勾选并安排修复。

---

## 审查范围与基线检查结果

- **源码范围**：`src/` 下全部 **89** 个业务源码文件（`.vue` 38 个 / `.ts` 49 个 / `.css` 2 个，共 19,656 行，不含 `__tests__`），以及 `vite.config.ts`、`eslint.config.ts`、`.oxlintrc.json`、`tsconfig.app.json`、`vitest.config.ts`、`index.html`、`package.json` 和 `dist/` 构建产物。
- **说明**：当前工作区原本存在未提交的 Git 改动（`git diff --stat` 为 `81 files changed, 2060 insertions(+), 274 deletions(-)`，最新修改时间为 `12:16`），本次审查基于该工作区当前代码快照执行。

### 自动化命令执行结果

| 命令 | 结果 | 备注 |
| --- | --- | --- |
| `npm run index:check` | 通过 | `[vibe-index] 索引已是最新（89 个文件）。` |
| `npm run type-check`（`vue-tsc --build`） | 通过 | 0 错误 |
| `npm run lint:check`（`oxlint . && eslint .`） | 通过 | `Found 0 warnings and 0 errors.`（131 个文件） |
| `npx vitest run` | 通过 | 39 个测试文件、246 项测试全部通过（运行期打印 `jsdom` 未实现 `Window.scrollTo()` 与 `HTMLCanvasElement.getContext()` 提示） |
| `npm run build-only`（`vite build`） | 通过 | `dist/` 构建耗时 543ms |

### 构建产物主要体积（`dist/assets/`）

| 产物 | 体积 | gzip |
| --- | --- | --- |
| `index-DSmFp1ga.css` | 206.55 kB | 31.89 kB |
| `url-BPF9lUZt.js` | 191.47 kB | 63.59 kB |
| `docs-D0hXlemw.js` | 187.77 kB | 73.24 kB |
| `TodoHomeView-BR-pvpM2.js` | 148.94 kB | 39.90 kB |
| `index-Ptek8WUC.js` | 92.11 kB | 32.91 kB |
| `AuthCardLayout-BQQznsc1.js` | 30.27 kB | 10.90 kB |
| `InsightsView-0KqDdp68.js` | 17.96 kB | 5.16 kB |
| `NavigationView-DVbZrVLO.js` | 13.39 kB | 5.37 kB |
| `TodoHomeView-jqOQPOI8.css` | 12.07 kB | 2.00 kB |

---

## 一、高优先级 Bug（14 项）

- [ ] **H1. 切换账号时 `watch` 执行顺序错位，旧账号筛选条件跨账号覆盖新账号 `sessionStorage`**
  - **涉及位置**：
    - `src/views/TodoHomeView.vue`：L141–L155（筛选持久化 watcher）、L205–L243（清理无效标签/计划组 watcher）、L528–L554（切号重置 watcher）
    - `src/stores/todo.ts`：L484–L504（`auth.currentEmail` 同步 watcher）
  - **触发条件与现象**：账号 A 设置了 `searchKeyword` 并选中了账号 B 不存在的 `selectedTag` 或 `selectedGroupId`，随后在同一标签页切换到账号 B（登录切号或跨标签页 `storage` 同步切号）。账号 A 的关键词、日期、来源和状态会写入账号 B 的 `sessionStorage` 键，覆盖账号 B 原有筛选记录，并在账号 B 页面显示账号 A 的搜索词。
  - **代码根因**：`todo.ts` 的切号 watcher 设置了 `{ flush: 'sync' }`，切号瞬间会清空列表并发起加载（本地仓储一个微任务即写入账号 B 的数据）。`TodoHomeView.vue` 中清理无效 `selectedTag` / `selectedGroupId` 的两个 watcher 声明顺序早于切号重置 watcher，且三者都是默认的 `flush: 'pre'`。执行队列刷新时，清理 watcher 先看到账号 B 的 `availableTags`/`allGroupBuckets` 与账号 A 残留的筛选变量，将标签或计划组置为 `null`；这会立即触发 `{ flush: 'sync' }` 的持久化 watcher，此时 `authStore.currentEmail` 已是账号 B、`hydratingFilters` 为 `false`，于是把账号 A 其余筛选字段写入账号 B 的 `sessionStorage`；随后切号重置 watcher 执行 `readWorkspaceFilterState(B)` 又把刚被写脏的数据读回界面。
  - **建议改法**：将 `TodoHomeView.vue` L528 监听 `authStore.currentEmail` 的 watcher 改为 `{ flush: 'sync' }`，同时增加变量 `filterOwnerEmail` 记录当前筛选 ref 归属的账号邮箱；持久化 watcher 写入前、以及清理无效标签/计划组 watcher 执行前，均先检查 `filterOwnerEmail === authStore.currentEmail`。

- [ ] **H2. 本地计划/计划组存储损坏或版本号不匹配时静默返回空数组，下次新建会覆写销毁全部历史数据**
  - **涉及位置**：
    - `src/repositories/local-plan-repository.ts`：L351–L388（`readPlans`）、L428–L441（`create`）
    - `src/repositories/local-plan-group-repository.ts`：L99–L142（`readGroups`）、L186–L226（`create`）
  - **触发条件与现象**：当 `localStorage` 中当前账号的计划键或计划组键因异常截断、手工编辑或 Schema 版本号升高（`version !== 1`）导致读取/解析失败时，页面静默显示空列表，无任何错误告警。用户此时新建 1 条计划或 1 个计划组，`create()` 会把 `[created]` 直接写回原存储键，永久覆写原本的历史记录。
  - **代码根因**：`readPlans()` 与 `readGroups()` 在 `storage.getItem` 抛错、`JSON.parse` 抛错、根节点结构非法或 `parsed.version !== *_STORAGE_VERSION` 时统一返回 `[]`，没有区分“键不存在（合法空数据）”和“键存在但内容损坏或版本不兼容”。
  - **建议改法**：仅在 `raw === null` 时返回 `[]`；当 `raw` 非空但 JSON 解析失败、结构不合法或版本号不支持时，抛出带明确错误码（如 `STORAGE_CORRUPTED` / `UNSUPPORTED_VERSION`）的 `PlanRepositoryError` / `PlanGroupRepositoryError`，阻断写入覆盖，并在界面报错区域提示用户处理。

- [ ] **H3. `unassignGroupOnRepository` 降级分支可复活已删计划、`clearGroupReferences` 丢弃 `updatedAt`，且 `removeGroup` 删组失败不回滚解绑**
  - **涉及位置**：`src/stores/todo.ts` L357–L394（`unassignGroupOnRepository`）、L464–L480（`removeGroup`）
  - **触发条件与现象**：
    1. 未实现 `clearGroupReferences` 的异步仓储走降级分支时，先 `repo.list()` 再逐条 `repo.update(plan.id, { groupId: null })`。若期间用户并发删除了某条计划，后续写回内存时 L387–L391 发现 `next` 中没有该 `id`，会执行 `next = [...next, updated]`，把已删计划重新插回列表。
    2. `clearGroupReferences` 分支（L365）丢弃了仓储返回的最新计划数组，仅将内存中对应计划的 `groupId` 改为 `null`，未同步更新后的 `updatedAt`（会影响 `collectUniquePlanTags` 按 `updatedAt` 选择同名标签颜色）。
    3. `removeGroup(id)` 先调用 `unassignGroupOnRepository` 落盘并改内存，再调用 `await repo.remove(id)`。若第二步抛错，页面报错“删除计划组失败”且计划组仍存在，但原组内所有计划已被永久改为“未分组”。
  - **代码根因**：降级分支未接入 `itemMutationSeq` 且无条件追加缺失 `id`；`clearGroupReferences` 未采用返回值；解绑与删组是两个独立操作，无存在性前置校验或事务回滚。
  - **建议改法**：降级分支只更新当前内存中仍存在的计划并检查 `itemMutationSeq`；`clearGroupReferences` 分支按返回记录同步 `groupId` 与 `updatedAt`；一期删组前先检查目标计划组存在，二期由后端单事务接口一并完成删组与解绑。

- [ ] **H4. `TodoEditorDrawer` 打开时若计划组尚未加载完成会静默清空原 `groupId`；提交中切换 `plan`/`initialDraft` 会导致旧请求关闭新抽屉**
  - **涉及位置**：`src/components/todo/TodoEditorDrawer.vue` L260–L345（`syncFormFromProps` 及 watcher）、L569–L597（`handleSubmit`）
  - **触发条件与现象**：
    1. 页面刷新直达或在慢异步仓储下，`todoStore.loadGroups()` 尚未返回（`todoStore.groupMap` 为空）时打开已分组个人计划的编辑抽屉，所属计划组显示为“未分组”；之后计划组加载完成也不会回填，用户只改标题并保存就会把原 `groupId` 静默改成 `null`。
    2. 抽屉保持打开且正在提交（`submitting === true`）时，若外部切换 `props.plan` 或 `props.initialDraft`，`syncFormFromProps()` 会重置 `submitting = false` 但未递增 `submitSeq`。旧请求返回后仍满足 `seq === submitSeq && props.show`，会发出 `saved` 并关闭刚切过去的新计划抽屉。
    3. `syncFormFromProps()` 内的 `await nextTick()`（L313）缺少批次号校验，连续切换时前一次回调会提前把 `syncingForm` 置为 `false`。
  - **代码根因**：`syncFormFromProps` 无条件用 `todoStore.groupMap.has(props.plan.groupId)` 校验且未判断 `todoStore.groupsLoaded`；仅在 `props.show` 变 `false` 时递增 `submitSeq`；`handleSubmit` 也未记录并比对发起时的 `authStore.currentEmail`。
  - **建议改法**：在 `!todoStore.groupsLoaded` 时暂保留原始 `groupId`（必要时在 `groupOptions` 中提供临时选项），待 `todoStore.groupsLoaded === true` 后再判断该分组是否存在；在 `syncFormFromProps` 开头同步递增 `submitSeq` 与独立 `syncSeq`，`await nextTick()` 后校验 `syncSeq` 和 `props.show`；在 `handleSubmit` 中快照 `authStore.currentEmail` 并在 `await` 后比对。

- [ ] **H5. 人机验证在 30 秒限流锁定期切换标签页再返回，弹窗停留在空九宫格无法自动拉题**
  - **涉及位置**：`src/composables/use-captcha-challenge.ts` L155–L165（对比 L120–L131、L167–L175）
  - **触发条件与现象**：连续选错 3 次进入 30 秒锁定时，`verify()` 调用 `clearChallenge()` 把 `challenge.value` 清为 `null`。期间切到其他标签页（触发 `visibilitychange` 停止 `countdownTimer`），等待超过 30 秒锁定到期后切回原标签页。锁定提示消失、状态恢复 `ready`，但九宫格区显示 9 个灰色空占位框，必须手动点击“换一组”才能拿到题目。
  - **代码根因**：`handleVisibilityChange()` 切回前台时仅调用了 `syncCountdown(activeEmail.value)`；当剩余时间算得 `<= 0` 时只把 `lockRemainingSeconds` 归零并返回 `0`，没有像 `tickCountdownFromMemory()` 与 `handleStorageSync()` 那样调用 `loadChallenge()`。
  - **建议改法**：在 `handleVisibilityChange()` 调用 `syncCountdown` 前记录 `const prevRateLimited = isRateLimited.value`，当返回 `<= 0` 且 `!loading.value && (prevRateLimited || !challenge.value)` 时触发 `void loadChallenge()`。

- [ ] **H6. `RegisterView` 表单异步校验期间组件卸载后仍会继续调用 `openFor`/`submitRegistration`，在已卸载 `useCaptchaChallenge` 内泄漏 500ms 定时器**
  - **涉及位置**：
    - `src/views/RegisterView.vue`：L148–L167（`handleSubmit`）
    - `src/composables/use-captcha-challenge.ts`：L206–L219（`openFor`）、L400–L412（`onBeforeUnmount`）
  - **触发条件与现象**：点击“注册并登录”执行 `await formRef.value?.validate()` 期间，若组件被卸载（例如另一标签页登录成功，`App.vue` 监听 `storage` 事件将当前页跳转至 `/`），`RegisterView` 仍会继续执行 `captcha.openFor(email)` 或 `submitRegistration(email)`；若该邮箱处于限流期，`openFor()` 会在 `onBeforeUnmount` 执行后启动新的 500ms `window.setInterval`，永不清理并在后台持续拉题。
  - **代码根因**：`LoginView.vue` L104 已在 `await formRef.value?.validate()` 后判断 `if (isUnmounted) return`，`RegisterView.vue` 遗漏了该检查；同时 `useCaptchaChallenge` 内部缺少 `isUnmounted` 标记。
  - **建议改法**：在 `RegisterView.vue` 的 `await formRef.value?.validate()` 后及 `if (shouldSubmitNow)` 前增加 `if (isUnmounted) return`；在 `use-captcha-challenge.ts` 内维护 `isUnmounted` 布尔值，在 `onBeforeUnmount` 设为 `true`，并在 `openFor`、`loadChallenge`、`verify`、`resetRateLimit`、`startCountdownInterval`、`scheduleTicketExpiry` 入口拦截已卸载调用。

- [ ] **H7. 任意账号登录成功都会清零全局 `clientFailures`，可用内置演示账号绕过跨邮箱登录人机验证**
  - **涉及位置**：`src/services/captcha/captcha-gate.ts` L247–L282（`clearLoginFailures`）
  - **触发条件与现象**：对目标邮箱 `victim1@a.com` 试错 1 次密码（全局计数为 1，低于阈值 2），再用公开的演示账号 `demo@photstatt.local` 登录成功并退出，随后再对 `victim2@a.com` 试错 1 次并再次登录演示账号。如此循环可对不同邮箱各试错 1 次密码，始终不触发人机验证。
  - **代码根因**：`clearLoginFailures(email)` 在任意邮箱登录成功后都会无条件执行 `state.clientFailures = null`。
  - **建议改法**：`clearLoginFailures(email)` 默认只删除 `state.emailFailures[normalized]`；仅当本次登录消耗了有效人机验证 ticket，或删除当前邮箱后 `state.emailFailures` 已为空时，才清空 `state.clientFailures`。

- [ ] **H8. `resolveCaptchaAssetUrl` 对 `/` 开头路径与带 `?`/`#` 的相对路径漏检目录穿越 `..` 与反斜杠 `\`**
  - **涉及位置**：`src/services/captcha/manifest-loader.ts` L50–L68
  - **触发条件与现象**：当 `manifest.json` 的 `item.src` 为 `"/../secret.png"`、`"/foo\\bar.png"`、`"/"`、`"..?x"`、`"..#x"` 或 `"dir/..#a"` 时，校验函数不会拦截，会返回可解析到上级目录、含反斜杠或指向站点根 HTML 的 URL。
  - **代码根因**：
    1. L50–L52 的 `if (trimmed.startsWith('/'))` 分支仅检查 `isSafeRootRelativePath(trimmed)` 即提前返回，绕过了 L54 的反斜杠检查和 L59 的 `..` 检查；且 `isSafeRootRelativePath('/')` 返回 `true`。
    2. L59 的 `cleaned.split('/').some((segment) => segment === '..')` 未先剥离 `?` 和 `#`，导致 `"..?x"`、`"..#x"`、`"dir/..#a"` 的路径段不等于 `'..'`。
  - **建议改法**：把反斜杠拦截移到所有站内路径分支之前；对非 `http(s)`/`data:` 路径先剥离 `?`/`#`，逐段校验不含 `..`（及解码后的 `..`）且非空，再通过 `new URL(..., 'http://local.invalid/...')` 确认解析后的 `pathname` 未跳出允许前缀。

- [ ] **H9. 损坏图片文件在 Canvas 解码失败时异常被吞掉，绕过校验直接写入 `localStorage`**
  - **涉及位置**：`src/utils/plan.ts` L406–L468（`compressDataUrlWithCanvas`、`processPlanImageFile`），调用方 `src/components/todo/PlanImageAttachments.vue` L122
  - **触发条件与现象**：上传或拖入体积 `<= 250KB`（Data URL `<= 360_000` 字符）、MIME 类型声明为 `image/png` 但实际内容损坏或伪造的文件时，界面不报错，直接把损坏的 Data URL 写入 `form.images` 并保存至 `localStorage`，缩略图和大图预览均显示裂图。
  - **代码根因**：`compressDataUrlWithCanvas` 调用 `loadImageElement(rawDataUrl)`，浏览器解码失败触发 `img.onerror` 抛出 `PlanImageError('READ_FAILED')`，却被 `catch { return null }` 吞掉；`processPlanImageFile` 收到 `null` 后直接保留未压缩的 `rawDataUrl` 返回。
  - **建议改法**：`compressDataUrlWithCanvas` 仅在运行环境不支持 `Image` 或 Canvas 2D 时返回 `null`；对 `loadImageElement` 抛出的 `PlanImageError('READ_FAILED')` 直接向上抛出以拒绝入库。同时在 `encodeCanvasImage`（L378–L401）执行 `toDataURL` 后设置 `canvas.width = 0; canvas.height = 0`，释放画布内存。

- [ ] **H10. 文档资源与 Markdown 净化存在三处规则冲突与全局钩子污染**
  - **涉及位置**：
    - `src/repositories/local-docs-repository.ts`：L20–L26（`DOC_ASSETS`）
    - `src/utils/markdown.ts`：L176–L184（`resolveDocAssetUrl`）、L199–L218、L440–L496（`ensureDocSanitizeHooks`、`sanitizeDocHtml`）
    - `src/components/docs/DocCoverArtwork.vue`：L28–L35
  - **触发条件与现象**：
    1. **生产构建下小 `.svg` 变裂图/丢封面**：`DOC_ASSETS` 的 `import.meta.glob` 包含 `svg`。开发模式下返回路径可正常显示，但 `vite build` 会将小于 4KB 的 `.svg` 内联为 `data:image/svg+xml,...`，随后被 `markdown.ts` L465 与 `DocCoverArtwork.vue` L32 的位图 Data URL 检查清除，正文 `<img>` 失去 `src`、封面退回默认几何图。
    2. **`blob:` 规则三处矛盾**：`resolveDocAssetUrl`（L181）放行 `/^blob:/i`，但 `sanitizeDocHtml` 未放宽 DOMPurify 默认 `ALLOWED_URI_REGEXP`（实测 DOMPurify 3.5.1 会删除 `blob:` 的 `src`），且 `DocCoverArtwork.vue` 也不放行 `blob:`。
    3. **全局 `DOMPurify` 钩子污染与漏检标签**：`ensureDocSanitizeHooks()` 在全局共享 `DOMPurify` 单例上永久注册 `afterSanitizeAttributes` 钩子且永不移除，后续项目其他调用方也会被删除非 `doc-heading-` 开头的 `id`；且供二期后端直出 HTML 使用的 `sanitizeDocHtml` 仅检查 `<a>` 和 `<img>`，实测会保留 `<area href="//evil.com" target="_blank">`（无 `rel="noopener noreferrer"`）、`<video src="//evil.com/v.mp4">` 与 `<audio src="//evil.com/a.mp3">`。
  - **建议改法**：从 `DOC_ASSETS` 的 glob 列表移除 `svg`（或在 Vite 配置中禁止 `.svg` 内联为 `data:`）；从 `resolveDocAssetUrl` 移除 `/^blob:/i`；改为独立 `DOMPurify` 实例或在 `try/finally` 内移除钩子，并将 `area`、`map`、`video`、`audio`、`source` 加入 `FORBID_TAGS`（或执行同等的协议相对路径与 `target`/`rel` 校验）。

- [ ] **H11. 文档阅读器跨文章跳同名标题锚点失效、`DocToc` 改 hash 脱节及 450ms 点击锁卡死高亮**
  - **涉及位置**：
    - `src/views/docs.vue`：L262–L264、L327–L357（`syncDocsScrollPosition`）、L361–L376、L503–L513
    - `src/components/docs/DocToc.vue`：L17、L59–L64、L92–L124
  - **触发条件与现象**：
    1. 从含 `## 快速开始` 的文章 A 跳转到 `/docs/article-b#doc-heading-快速开始` 时，`<Transition name="docs-pane" mode="out-in">` 仍在离场阶段，`document.getElementById` 命中文章 A 即将销毁的旧节点并返回 `true`，导致新文章挂载后不会滚动到目标章节。
    2. `DocToc.vue` L97 直接调用 `window.history.replaceState` 改地址栏 hash，未通过 Vue Router 更新，导致 `route.hash` 与地址栏不一致：之后若触发 `loadDocs()` 会跳回旧 hash；点击侧边栏当前文章 `<RouterLink>` 也不会清除残留 hash 或回到顶部。
    3. 点击目录项设置 450ms 的 `lockNearBottomUntil` 后：若在 450ms 内切换文章，`watch(() => props.headings)` 与 `refresh()` 调 `updateActiveHeading()` 会被该锁跳过；若平滑滚动在 150ms 内结束且用户在剩余 300ms 内滚轮滚动停下，到期后无新 `scroll` 事件，`activeId` 会停留在旧章节。
  - **建议改法**：`docs.vue` 在 `nextSlug !== prevSlug` 且目标路由含 hash 时直接置 `pendingHashScroll = true`，统一交由 `@after-enter="handlePaneAfterEnter"` 滚动；`DocToc` 通过事件让 `docs.vue` 用 `router.replace` 更新 hash；在 `refresh()` 与 `props.headings` 变化时清零 `lockNearBottomUntil`，并加到期定时器补调一次 `updateActiveHeading()`（卸载时清理定时器）。

- [ ] **H12. 个人工作日历月视图日格 `<div role="button">` 嵌套 `<button>`，键盘回车跳转日视图失效**
  - **涉及位置**：`src/components/todo/PersonalCalendarView.vue` L167–L200
  - **触发条件与现象**：月视图中用键盘 Tab 聚焦某天左上角日期数字按钮或右上角 `+N` 按钮，按 `Enter` 或 `Space` 时，不会切换至该日视图，而是弹出“新建个人计划”抽屉。
  - **代码根因**：外层日格 `<div role="button" tabindex="0">` 绑定了 `@keydown.enter.prevent` 和 `@keydown.space.prevent`，内部日期按钮与 `+N` 按钮只写了 `@click.stop`，未阻止 `keydown` 冒泡；同时 `role="button"` 内嵌套 `<button>` 违反 ARIA 规范。
  - **建议改法**：移除外层容器的 `role="button"` 与键盘事件，将“点击空白区域新建”改为与日期/`+N` 按钮同级的独立 `<button>`。

- [ ] **H13. 甘特图短计划条缩放手柄占满拖动区导致无法拖动，且月末右边缘溢出轨道**
  - **涉及位置**：
    - `src/components/todo/PersonalGanttView.vue`：L464–L491
    - `src/utils/plan-schedule-layout.ts`：L579–L581（`computeGanttBarGeometry`）
  - **触发条件与现象**：在月区间（31 天，`minTrackWidthPx = 1364px`）查看 1 小时等短计划时，条宽被钳制为 `0.6%`（约 `8.2px`）；左右两个 `.gantt-bar__handle` 各宽 `6px`（合计 `12px`）且绑定 `@pointerdown.stop`，几乎点不到条身无法执行 `move` 拖拽；同时计划条自带 `px-2 border border-l-4`（横向占 `21px`），在 `border-box` 下被迫撑到 `21px`，靠近月末的计划条向右溢出轨道且标题区宽度被压至 `0px`。
  - **代码根因**：最小宽度按固定百分比 `0.6%` 计算，未结合实际轨道像素宽度、手柄宽度与横向内边距。
  - **建议改法**：结合轨道像素宽度设置最小像素宽度并同步修正右边缘 `leftPercent`；条宽低于阈值（如 `< 36px`）时隐藏两侧独立缩放手柄、缩小横向内边距，优先保证整体拖动可用且不溢出。

- [ ] **H14. 友链占位卡片在深色主题下仍显示阴影（`dark:shadow-[...]` 覆盖 `shadow-none`）**
  - **涉及位置**：`src/components/friends/FriendLinkCard.vue` L59–L65
  - **触发条件与现象**：将友链设为 `disabled: true` 或清空 `href` 进入占位态后，在深色主题（`[data-ui-theme='dark']`）下，占位卡片依然带着本应只在可点击态显示的投影 `shadow-[0_8px_24px_rgb(0_0_0/0.3)]`。
  - **代码根因**：静态 `class`（L59）包含 `dark:shadow-[0_8px_24px_rgb(0_0_0/0.3)]`，动态 `:class`（L64）在占位态仅追加了 `shadow-none`。经 Tailwind v4.3.5 编译产物核验，`.dark\:shadow-[...]` 排在 `.shadow-none` 之后且 `:where([data-ui-theme='dark'], ...)` 权重为 0（两者优先级相同），导致前者覆盖后者。
  - **建议改法**：将 `bg-paper`、`shadow-[0_6px_20px_rgb(0_0_0/0.06)]`、`dark:shadow-[0_8px_24px_rgb(0_0_0/0.3)]` 全部移入 `linkState === 'active'` 分支，与占位态的 `bg-subtle shadow-none` 互斥。（`NavigationLinkCard.vue` L60–L66 同样建议把 `bg-paper` 与 `bg-subtle` 改为互斥分支。）

---

## 二、中优先级 Bug 与交互/边界缺陷（15 项）

### 认证与人机验证

- [ ] **M1. 一次性验证 Ticket 过期后 `verificationTicket` 未清空，“人机验证已通过”横幅持续错误显示**
  - **涉及位置**：`src/composables/use-captcha-challenge.ts` L102–L113、L155–L165、L206–L219、L367–L369；`src/views/LoginView.vue` L61–L64、L110–L125
  - **现象与根因**：设备休眠/后台标签页节流导致 `setTimeout` 未触发，或给 `CaptchaGateService` 传入了短于默认 `TICKET_TTL_MS`（5 分钟）的自定义 `ticketTtlMs` 时，点击登录触发 `captcha.hasValidTicket(email)` 返回 `false` 并重开弹窗，但不会把 `verificationTicket.value` 置为 `null`；用户点“返回修改”关闭弹窗后，登录页仍显示绿色“人机验证已通过”提示。且 `scheduleTicketExpiry()` 硬编码使用 `TICKET_TTL_MS + 100`。
  - **建议改法**：由 `CaptchaGateService` 返回 `expiresAt`（或提供剩余有效期查询），让 `scheduleTicketExpiry()` 按真实剩余毫秒数定时；在 `use-captcha-challenge.ts` 增加 `syncTicketValidity()`，在 `handleVisibilityChange()` 切回前台与 `openFor()` 打开弹窗时检查并清空失效的 `verificationTicket.value`。

- [ ] **M2. 账号表 `localStorage` 损坏时不回种预置演示账号，且 `list()` 与 `findByEmail()` 行为不一致**
  - **涉及位置**：`src/repositories/local-account-repository.ts` L154–L216
  - **现象与根因**：`readAccounts()` 在存储为空、读取抛异常、过滤后账号为空时都会调用 `seedInitialAccounts()`，但唯独在 `JSON.parse` 失败（L172）和根节点/版本不匹配（L181）时直接返回 `[]` 且不修复存储。这会导致点击“填入演示账号”后登录一直报“邮箱或密码错误”，而 `ADMIN_ACCOUNT` 因 L211 特判仍可登录；且历史存储不含 `ADMIN_ACCOUNT` 时 `list()` 与 `findByEmail()` 结果不一致。
  - **建议改法**：L172 与 L181 改为 `return this.seedInitialAccounts()`；在 `list()` 中当 `this.seedDemo` 为 `true` 且结果缺失 `ADMIN_ACCOUNT` 时补入其拷贝。

- [ ] **M3. `router.replace` 异步块加载失败时报错自相矛盾，或退出登录后触发未捕获拒绝且无法重试**
  - **涉及位置**：`src/views/LoginView.vue` L126–L147；`src/views/RegisterView.vue` L113–L128；`src/components/common/AccountMenu.vue` L67–L77
  - **现象与根因**：登录/注册页把 `await router.replace(target)` 放在认证 `try/catch` 内，已写入会话并弹出“登录成功”/“注册成功”后若路由块加载失败，页面错误框会显示“登录失败，请稍后重试”/“注册失败，请稍后重试”；`AccountMenu.vue` 未捕获 `await router.replace('/login')` 异常，且此时 `authStore.logout()` 已把 `isAuthenticated` 置为 `false`，用户留在原页再点“退出登录”会被 L68 拦截无法重试。
  - **建议改法**：将登录/注册页的 `router.replace(target)` 移出认证 `try/catch`，单独捕获并提示“页面跳转失败，请刷新页面重试”；在 `AccountMenu.vue` 中捕获 `router.replace('/login')` 失败并提示刷新或调用 `window.location.assign('/login')`。

- [ ] **M4. 注册写账号表与写会话分两步且无回滚，配额临界时留下孤立账号**
  - **涉及位置**：`src/stores/auth.ts` L146–L166
  - **现象与根因**：若 `repository.create()` 写入 `photstatt.phase1.accounts.v1` 成功，但紧接着 `persistSession()` 写入 `photstatt.phase1.session.v1` 触发配额溢出，接口抛 `STORAGE_UNAVAILABLE` 并保持未登录态；用户清理空间后重新注册会提示“该邮箱已注册”。
  - **建议改法**：捕获 `persistSession()` 失败时明确提示“账号已创建，但无法保存登录状态，请清理存储空间后直接登录”，或在一期本地仓储增加删除回滚方法。

### 个人计划核心与组件

- [ ] **M5. 全仓所有 `loadGroups` 调用均传 `{ silent: true }`，`groupsLoading` / `groupsLoadError` 成为死状态**
  - **涉及位置**：`src/stores/todo.ts` L180–L182、L403–L405、L501；`src/views/TodoHomeView.vue` L217–L243、L462；`src/views/InsightsView.vue` L176、L181；`src/App.vue` L179；`src/components/todo/PlanGroupManager.vue` L83
  - **现象与根因**：全仓 9 处 `loadGroups` 调用全传 `{ silent: true }`，`todo.ts` L103/L129 仅在 `!silent` 时设置 `groupsLoading` 与 `groupsLoadError`。因此计划组接口报错时界面没有任何提示，且 `groupsLoaded` 永久为 `false` 会使 `TodoHomeView.vue` L228 的无效分组自动清除 watcher 一直短路。
  - **建议改法**：在 `TodoHomeView.vue` 首屏/重试和 `PlanGroupManager.vue` 打开加载时改为非 silent 调用 `loadGroups()`，并在 `PlanGroupManager.vue` 展示 `groupsLoading` 和 `groupsLoadError` 重试按钮。

- [ ] **M6. `applyMutation` 未清除 `loadError`，首屏报错态下切视图新建计划后仍停留在失败提示**
  - **涉及位置**：`src/stores/todo.ts` L151–L159；`src/views/TodoHomeView.vue` L734–L741、L888–L900
  - **现象与根因**：`todoStore.loadError` 非空时，`TodoHomeView.vue` 标题栏视图切换器仍可点击；用户切到日历或甘特图后，“新建计划”按钮会显示，创建保存成功后 `applyMutation` 只改了 `items.value` 没清 `loadError`，卡片内仍渲染 `UiAlert` 看不到刚建的计划。
  - **建议改法**：`loadError` 非空时禁用/隐藏视图切换与新建按钮，或在 `applyMutation` 成功恢复可用后按策略清理 `loadError` 并重新拉取。

- [ ] **M7. 无任务计划改为“已完成”时的进度联动规则不一致**
  - **涉及位置**：`src/stores/todo.ts` L346–L353（`toggleComplete`）；`src/components/todo/TodoEditorDrawer.vue` L455–L460（`handleStatusChange`）；`src/repositories/local-plan-repository.ts` L123–L128、L271–L279
  - **现象与根因**：列表勾选完成会把无任务且未手动覆盖的计划进度设为 `100`（取消勾选置 `0`）；但在编辑抽屉里把状态改为“已完成”并保存，或调用 `create({ status: 'completed' })` 不传 `progress` 时，落盘 `progress` 仍为 `0`（仅旧数据缺失 `progress` 反序列化时 L126 才补 `100`），导致 `InsightsView` 的“平均计划进度”偏低。
  - **建议改法**：在 `TodoEditorDrawer.vue` 的 `handleStatusChange`（无任务且 `!form.progressManualOverride` 时切到 `completed` 置 `100`、切到 `not_started` 置 `0`）与 `LocalPlanRepository.validateAndNormalizeInput` 中保持同一规则。

- [ ] **M8. `TodoHomeView` 异步写操作缺少卸载/切号检查，且删除编辑项时抽屉退场标题闪跳**
  - **涉及位置**：`src/views/TodoHomeView.vue` L480–L513、L528–L554、L582–L609、L633–L657、L696–L713
  - **现象与根因**：`handleGanttReschedule`、`handleToggleComplete`、`requestDelete` 在 `await` 返回后未检查组件是否已卸载或 `authStore.currentEmail` 是否已变化；切号 watcher 未清空 `togglingIds` 与 `reschedulingIds`；跨标签页删除（L507）或本页确认删除（L699）当前正编辑的计划时立即把 `editingPlan.value = null`（且 L701 未清 `editingPlanAccountEmail`），导致抽屉 300ms 退场中途标题从“编辑个人计划”闪跳为“新建个人计划”。
  - **建议改法**：三个异步函数记录 `emailSnapshot` 并维护 `isUnmounted`，`await` 后不匹配则跳过提示与状态更新；切号时清空 `togglingIds` 和 `reschedulingIds`；删除当前编辑项时仅置 `drawerVisible.value = false`，交由 `watch(drawerVisible)` 的 320ms 定时器统一清空。

- [ ] **M9. 标签缺少 `id` 唯一性去重，且 `#RGB` 简写色值校验前后矛盾**
  - **涉及位置**：`src/repositories/local-plan-repository.ts` L155–L199；`src/utils/plan.ts` L117–L135、L190–L217
  - **现象与根因**：`validateAndNormalizeTags` 与 `sanitizePlanTags` 只按 `label` 去重，未检查 `id` 重复（与 `sanitizePlanImages` / `sanitizePlanTasks` 不同），重复 `id` 会导致 `TodoHomeView.vue` L867/L1043 触发 Vue duplicate key；另外 `normalizeHexColor` 支持展开 `#RGB`，但写路径先调用只匹配 6 位的 `isValidHexColor`，直接拒绝了 `#F00`。
  - **建议改法**：参照 `sanitizePlanImages` 维护 `seenIds`，遇到重复 `id` 重新调用 `createPlanAssetId('tag')`；统一 `#RGB` 规则（要么 `isValidHexColor` 放行 3 位再由 `normalizeHexColor` 展开为 6 位落盘，要么写明仅接受 6 位并收敛注释）。

- [ ] **M10. 日历周/日视图短计划遮挡、`24:00` 文案倒挂，以及时间/筛选/统计边界漏洞**
  - **涉及位置**：
    - `src/components/todo/PersonalCalendarView.vue` L286、L390 & `src/utils/plan-schedule-layout.ts` L421–L425：周视图 `min-h-[1.5rem]`（约 30 分钟高度）、日视图 `min-h-[1.75rem]`（约 14 分钟高度）大于真实时间高度，导致紧邻短计划（如周视图 `09:00-09:15` 与 `09:15-09:30`、日视图 `09:00-09:05` 与 `09:05-09:10`）被排在同一列互相遮挡，`23:55-24:00` 向下溢出底边。
    - `src/utils/plan-schedule-layout.ts` L64–L78（`formatWeekEventTimeLabel`）：精确结束于次日 `00:00` 时 `plan.endAt > nextDayStart` 为 `false`，周视图卡片显示 `09:00 - 00:00` 或 `00:00 - 00:00`。
    - `src/utils/time.ts` L16–L35：`overlapsTimeRange` 未校验 `startAt < endAt && rangeStart < rangeEnd`（外部项目计划若零时长或倒挂会误判重叠）；`defaultPlanRange(NaN)` 返回 `{ startAt: NaN, endAt: NaN }`。
    - `src/utils/plan-urgency.ts` L29–L37 & `src/utils/plan-insights.ts` L74–L79：`isPlanOverdue` 使用 `plan.endAt < now`，在 `now === plan.endAt` 边界时刻按半开区间 `[startAt, endAt)` 应已逾期，却被判为 `deadline_soon`。
    - `src/utils/plan-filter.ts` L428–L437：`filterPlans` 未传 `validPersonalGroupIds` 时自行构建的 `groupIdSet` 未对 `plan.groupId` 调用 `.trim()`，与 L171 `resolvePlanGroupBucketId` 不一致。
    - `src/utils/plan-insights.ts` L267、L377–L388：`buildTimelinePlansFromSorted` 逾期 ≥ 8 条时会挤掉今天正在进行的全部计划，历史回补按 `startAt` 最大而非 `endAt` 最近选取；`getPlanGroupInsights` 调用 `buildWorkspaceGroupBuckets` 未传用户的 `virtualGroupOrder`，导致统计页虚拟项目组顺序与主页不一致。
  - **建议改法**：`buildDayTimeGridEvents` 按最小视觉占用时长（周 30 分钟、日 15 分钟）分栏并钳制贴底 `topPercent`；`formatWeekEventTimeLabel` 对 `endAt === nextDayStart` 格式化为 `24:00` 或全天；`overlapsTimeRange` 补区间合法检查、`defaultPlanRange` 对非有限值回退 `Date.now()`；统一 `isPlanOverdue` 边界；`plan-filter.ts` L435 补 `.trim()`；`getPlanGroupInsights` 透出并传入 `virtualGroupOrder` 参数。

- [ ] **M11. 甘特图拖拽与表头分组的 4 处边界缺陷**
  - **涉及位置**：`src/components/todo/PersonalGanttView.vue` L72–L95、L153–L310、L464–L491
  - **现象与根因**：
    1. 未记录和校验 `event.pointerId`，未调用 `setPointerCapture`，`.gantt-bar` 未设 `touch-action: pan-y`（多指触控会提前提交，触屏横拖会被 `.gantt-board` 滚动抢占触发 `pointercancel`）。
    2. L306 只监听 `[mode, anchor]` 取消拖拽，未监听 `props.buckets`；拖拽期间若计划被跨标签页删除或切号，松手仍用旧 `session.plan` 发出 `reschedule-plan`。
    3. 点击 `.gantt-bar__handle` 但位移 `< 4px` 时，`@pointerdown.stop` 不阻止后续 `click` 冒泡到 `.gantt-bar` 触发 `handleBarClick` 误开抽屉；固定 80ms `suppressNextClickPlanId` 在条外松手后会吞掉下一次快速点击；离屏裁剪侧（`clippedStart`/`clippedEnd`）仍显示缩放手柄且无延续标识。
    4. `headerTicks` L82 按固定步长 `chunkSize = 4`（周）或 `6`（日）切分 `ticks`，夏令时切换日（23h/25h）之后每个分组起点不再对齐 `00:00`，导致后续日期的 `MM-DD` 表头标签全部消失。
  - **建议改法**：记录并过滤 `pointerId`，加上 `touch-action: pan-y`；监听 `props.buckets` 发现当前计划消失或起止变化即 `cancelDrag()`；手柄补 `@click.stop` 并按 `clippedStart`/`clippedEnd` 隐藏对应侧手柄；周/日表头改为按 `major` 边界或小时整除分段聚合。

- [ ] **M12. `TodoEditorDrawer` 表单校验、归档锁定、进度锁死、重复 DOM `id` 与遮罩误关**
  - **涉及位置**：`src/components/todo/TodoEditorDrawer.vue` L165–L182、L287–L309、L473–L545、L601–L615、L637、L748–L824
  - **现象与根因**：
    1. 项目计划提交时 `normalizeAndValidateTasks`（L494–L545）只校验标题非空，未校验标题最大长度与任务数量上限；已归档项目计划（`projectPlan.projectArchived === true`）仅展示了标签，未纳入 `canManageProjectPlan` 与 `submitDisabled` 锁定只读。
    2. `TodoEditorInitialDraft` 仅传单边 `startAt`（如明天 `09:00`）而省略 `endAt` 时，默认 `draftEnd` 取当前时间 `+ 1h`，`isValidPlanRange` 失败后整组初值被丢弃。
    3. 无子任务时拖动进度条设了 `progressManualOverride = true`，但“恢复自动”按钮要求 `form.tasks.length > 0`（L778），无法解除手动标记；删光已完成子任务且非手动覆盖时，进度停留在 `100%`。
    4. `path="progress"`、`path="tags"`、`path="tasks"` 的 `<UiFormItem>` 通过 `provide` 向内部多个控件注入同一 `inputId`，导致 `UiSlider`/`UiInputNumber`、`UiInput`/`UiColorPicker` 及任务列表每行所有控件共享重复 DOM `id`。
    5. 打开抽屉内 `UiDateTimePicker` 后点击遮罩，浏览器 popover 轻关闭和 `<UiDrawer>` 遮罩点击同时触发，一次点击会连带关掉整个编辑抽屉。
  - **建议改法**：`normalizeAndValidateTasks` 复用 `normalizePlanTaskInputs`；将 `!projectPlan.value?.projectArchived` 纳入编辑权限；仅传 `startAt` 时默认 `draftEnd = draftStart + ONE_HOUR_MS`；删除最后一个子任务且非手动覆盖时按计划状态重置进度；为复合子组件非主控件显式传入唯一 `id`；当存在打开的 `:popover-open` 子弹层时首次点遮罩仅收起弹层。

- [ ] **M13. 计划子编辑器（附图、标签、计划组、任务）交互边界缺陷**
  - **涉及位置与现象**：
    - `src/components/todo/PlanImageAttachments.vue`（L61–L88、L141–L143、L191–L219、L360–L399、L432–L439）：注——本组件全部使用 Base64 Data URL，**无 ObjectURL 泄漏**。真实问题是：满 4 张后拖拽/粘贴直接 `return` 无超限提示；剪贴板同时含 `text/plain` 和 `image/png`（如 Excel/Word）时误拦截并丢弃纯文本；在外链输入框粘贴截图也会触发上传；满 4 张后 `showImageUrlInput` 未复位（删除任一张后输入框意外弹回）；`:active="false"` 触发 `invalidatePendingBatch` 时未清空 `fileInputRef.value.value`；多图报错只显示 `errors[0]`；缩略图无 `@error` 处理；外链 placeholder 只写 `https://` 但实际也接受 `http://`。
    - `src/components/todo/PlanTagEditor.vue`（L51–L85、L152–L177、L211–L263）：选中旧标签改色态（`editingTagId !== null`）下输入新标签名再点色板，会同时覆写旧标签颜色；`handleTagColorUpdate`（L71）缺少 `props.disabled` 守卫；达标签上限后 `UiColorPicker` 未禁用；`historyTags` 未校验 `MAX_PLAN_TAG_LABEL_LENGTH`；预览未调用 `normalizeTagLabel`。
    - `src/components/todo/PlanGroupManager.vue`（L82、L124–L128、L242–L262、L290–L300、L346–L360）：点“重命名”后未 `nextTick` 聚焦输入框（按 `Esc` 直接关掉整个 `UiModal`）；所有操作共用 `busy` 导致重命名/排序/删组时“新建计划组”按钮也显示 loading；达 30 个上限时无配额提示；`UiPopconfirm` 未传 `:disabled="busy"`；新建表单 `@submit.prevent` 未显式拦截中文输入法 `isComposing`。
    - `src/components/todo/PlanTaskEditor.vue`（L74–L86、L125–L129、L185–L188、L263–L296、L339）：行内清空已有任务标题无即时红框和行内提示，提交报错只在抽屉最顶部出现；`buildAssigneeSelectOptions(task)` 在 `v-for` 中每次渲染新建数组和 `Set`；`readOnlyStructure === true` 且无任务时仍提示“添加任务后自动计算进度”；切为只读未收起 `expandedDueTaskId`。

### 文档中心、导航与通用组件

- [ ] **M14. 文档中心 5 处边界问题**
  - **涉及位置与现象**：
    1. `src/views/docs.vue` L171–L177：访问 `/docs/<slug>` 加载失败（`activeError` 非空）时，顶部面包屑未判 `activeError`，错误显示“文档不存在”。
    2. `src/views/docs.vue` L413、L474–L482、L619–L623、L653–L657：视口宽度**正好为 `1120px`** 时，`matchMedia('(min-width: 1121px)')` 判为 `false` 卸载 `<DocToc>`，但 Tailwind v4 的 `max-[1120px]:...` 编译为 `width < 1120px`（不含 `1120px`），导致主网格保持三列、右侧留出 `15.5rem` 空白。
    3. `src/views/docs.vue` L235–L254、L504–L518：角色从 `admin` 降级为 `user` 重载期间未清空 `articles.value`，模板 `v-if="activeSlug && activeArticle"` 优先级高于加载态分支，管理员文档正文在 `<UiSpin>` 遮罩下仍留在 DOM 中。
    4. `src/views/docs.vue` L308–L310、L327–L348：无关 `popstate` 会让 `skipNextScrollReset` 残留为 `true`，导致下一次正常导航跳过滚顶；且前进/后退到带 hash 的文档因 `router/index.ts` 无 `scrollBehavior` 无法定位到目标标题。
    5. `src/components/docs/DocCard.vue` L31、`DocSidebar.vue` L242、`DocArticleReader.vue` L139/L151、`src/utils/markdown.ts` L50/L250：文档链接直接拼 `/docs/${article.slug}` 未做 URL 编码，含 `#`/`?`/`%`/`/` 的 `slug` 会路由错乱；`FIRST_H1_PATTERN` 允许零空格匹配结尾 `#`，会把 `# C#` 误截为 `C`（应改为 `/^#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*(?:\r?\n|$)/`）。
  - **额外细节**：`src/components/docs/DocToc.vue` L65–L71 在短文档中仅滚 30px 即触发触底跳到最后一个标题；`src/components/docs/DocSidebar.vue` L55–L65 空分类仍可旋转展开箭头，直达 `fallbackArticle` 时移动端顶部标签退回“全部帮助文档”；`src/utils/markdown.ts` L48 不识别空 `---\n---` Frontmatter，L410–L425 `extractHeadingText` 在 `softbreak`/`hardbreak` 处缺少空格。

- [ ] **M15. 非根路径部署资源 404 与通用/导航组件校验缺口**
  - **涉及位置与现象**：
    1. `src/components/friends/FriendLinkCard.vue` L29–L31 & `src/components/navigation/NavigationLinkCard.vue` L45–L51：对命中 `isSafeRootRelativePath` 的地址（如 `src/content/friends/links.ts` L35 的 `'/friends/xauat-lab-safety.webp'`）未拼接 `normalizeBaseUrl()`，以非根路径（如 `--base=/photstatt/`）部署时会 404。
    2. `src/components/common/StateCharacterCard.vue` L44、L75–L86、L100–L102：外部传入 `imageSrc=""`、空白串或非法协议时不回退内置立绘，且 `<img>` 无 `@error` 回退；`<UiText>` 渲染 `resolvedDescription` 缺少 `v-if="resolvedDescription"`。
    3. `src/views/NavigationView.vue` L42–L59、L102–L119、L209–L250：若存在 `categoryId` 不在 `props.categories` 中的孤立链接，统计计数与 `filteredLinks` 会包含该链接，但 `groupNavigationLinks` 会丢弃它，极端情况下搜索结果非空却既不渲染卡片也不渲染空态提示。

---

## 三、性能、包体积与架构优化点（4 项）

- [ ] **P1. Base64 附图放 `localStorage` 易打满配额，且每次写操作同步全量解析与正则扫描**
  - **涉及位置**：`src/utils/plan.ts` L36–L38、L177–L186、L413–L460；`src/repositories/local-plan-repository.ts` L202–L241、L351–L418
  - **问题**：单张图上限 `360_000` 字符（UTF-16 约 720 KB），2 条满 4 图的计划即接近 5 MB `localStorage` 配额；`validateAndNormalizeImages` 未检查 `src.length <= MAX_PLAN_IMAGE_DATA_URL_LENGTH`；每次勾选完成都会执行整份 `JSON.parse` + 对全部 Base64 逐字符查控制字符和跑全串正则 + 整份 `JSON.stringify`；且 `processPlanImageFile` 仅对未超限 `image/gif` 跳过重编码，小 PNG 仍会被有损转码（无 WebP 支持时铺白底转 JPEG 还会丢失透明背景），大图最多同步跑 10 次 `canvas.toDataURL`。
  - **建议改法**：补充长度校验；在 `LocalPlanRepository` 缓存上次读取的原始字符串与解析对象（`raw === lastRaw` 时跳过重复解析和正则扫描），后续可把本地图片 Blob 移入 IndexedDB；对小体积且尺寸不超限的 PNG/WebP 直接保留原图。

- [ ] **P2. `TodoHomeView-*.js` 首屏包体积达 148.94 kB，且单文件 1207 行承担过多职责**
  - **涉及位置**：`src/views/TodoHomeView.vue`
  - **问题**：首屏默认只展示列表视图，却同步打包了 `PersonalCalendarView`、`PersonalGanttView`、`TodoEditorDrawer`、`PlanGroupManager` 和 `photstatt-ui/date-picker`。
  - **建议改法**：用 `defineAsyncComponent` 按需异步加载日历、甘特图、计划组管理弹窗与编辑抽屉；将工具栏、分组/平铺列表和弹层编排拆分为独立子组件，缩小状态变化时的模板重渲染范围。

- [ ] **P3. 60 秒时钟连带重算非时间字段、切页重复 `UiSpin` 闪烁、时钟未对齐整分**
  - **涉及位置**：`src/views/TodoHomeView.vue` L177、L296–L352、L516–L518；`src/views/InsightsView.vue` L95–L138、L180–L187；`src/composables/use-live-clock.ts` L30–L35
  - **问题**：
    1. `TodoHomeView` 的 `listSections` 把 `urgencyNow` 与日期格式化、进度、任务统计耦合在同一 `computed`，每 60 秒重建全部行对象。
    2. `InsightsView` 每次 `insightsNow` 跳动独立扫描/排序 `todoStore.plans` 5 次，并重算 `formattedRange`、`groupLabel`、`progressSummary`。
    3. `TodoHomeView.onMounted` 无条件调用非 silent `load()`；`InsightsView.onMounted` 用 `plans.length > 0` 而非 `plansLoaded` 判断，导致切页或 0 计划账号每次进入都闪烁 loading。
    4. `useLiveClock` 固定从挂载时刻起每 60 秒 `setInterval`，跨整分或跨午夜最长延迟近 60 秒。
  - **建议改法**：`TodoHomeView` 将静态行字段与仅依赖 `urgencyNow` 的 `Map<planId, PlanUrgency>` 拆开；`InsightsView` 复用单次排序并拆出静态派生；两页统一按 `todoStore.plansLoaded && !todoStore.loadError` 决定是否传 `{ silent: true }`；`useLiveClock` 改用按 `60_000 - (Date.now() % 60_000)` 递归 `setTimeout` 对齐整分。

- [ ] **P4. 日历周/日视图大量空白时段 `<button>` 引发键盘 Tab 陷阱与首行标尺裁切**
  - **涉及位置**：`src/components/todo/PersonalCalendarView.vue` L208–L226、L244–L286、L369、L373–L387
  - **问题**：日视图在所有事件按钮前渲染了 288 个可聚焦空白时段按钮（周视图 168 个），键盘用户必须按 288 次 Tab 才能到达第一条计划，且缺 `focus-visible` 样式；日视图首个 `00:00` 标签因 `-mt-1.5` 顶部被裁剪；月视图未渲染 `continuesBefore` / `continuesAfter` 跨周延续标识；甘特图每行左侧按钮与右侧 `.gantt-bar` 双重聚焦停靠且右侧条缺 `aria-label`；`PlanGroupHeader` 的 `▸`/`▾` 缺 `aria-hidden="true"` 与折叠按钮 `focus-visible`；`ScheduleToolbar` 的 `UiRadioGroup` 缺 `aria-label`、`heading` 缺 `aria-live="polite"`。
  - **建议改法**：空白时段点击改为单层容器事件委托（按点击坐标换算时间槽）或将事件按钮置于 Tab 顺序之前，并补齐上述 ARIA 属性与 `focus-visible` 样式。

---

## 四、代码冗余、细节瑕疵与 `AGENTS.md` 规范核查

### 死代码与重复逻辑

- [ ] `src/utils/plan-schedule-layout.ts` L41–L61（`resolveSchedulePlanVisualClasses`）与 L462–L465（`formatMinuteOffsetLabel`）：全仓源码及测试零调用，日历和甘特图各自重写了配色函数。
- [ ] `src/utils/plan-insights.ts` L422–L435（`getPlanInsights`）：业务代码零调用。
- [ ] `src/views/TodoHomeView.vue` L177（`workspaceSummary`）：与 `src/stores/todo.ts` L185 的 `todoStore.summary` 重复调用 `getPlanSummary`。
- [ ] `src/views/TodoHomeView.vue` L762–L859：计划数为 0 但存在空计划组时，计划组筛选条显示而顶部工具栏隐藏，点击空组后页头变为“筛选结果 0 / 共 0 条”但“清空筛选”按钮不可见。
- [ ] `src/utils/plan.ts`：`SAFE_DATA_IMAGE_PATTERN`（L27）与 `src/utils/url.ts` L5 重复定义且白名单差 `avif`；`isRecord`（L50–L52）仅单行转发 `isPlainRecord`；`sanitizePlanTasks`（L620）手写 `trim().toLowerCase()` 未复用 `normalizeEmail`。
- [ ] `src/repositories/local-plan-repository.ts` L155–L241 与 `src/utils/plan.ts` L190–L241：标签与图片校验/过滤逻辑大段重复；`src/stores/todo.ts` L193–L194 的 `itemMutationSeq`/`groupItemMutationSeq` 在 `remove`/`removeGroup` 完成后未 `delete(id)`。
- [ ] `src/views/NavigationView.vue` L102–L109 对已按角色过滤的 `accessibleLinks` 重复做角色过滤；L215 的 `<StateCharacterCard class="nav-search-empty mt-2">` 中 `mt-2` 排在内置 `mt-[2.75rem]` 之前不生效；L156–L247 模板多缩进 2 空格。
- [ ] `src/views/ForbiddenView.vue` L22 的 `.forbidden-page` 与 `src/components/common/link.vue` L11–L17 导出的 `SiteLinkItem` 全仓无引用。
- [ ] `src/components/todo/PlanTagBadge.vue` L63 与 L133 重复阻止 `click` 冒泡（保留一处即可）。

### 安全细节、文案与拼写

- [ ] `src/types/Account.ts` L25–L28：`resolveSystemRole` 比较 `PRESET_ADMIN_EMAIL` 前未做 `trim().toLowerCase()`，且旧记录为 `'user'` 时与 `LocalAccountRepository.findByEmail` 强制返回 `ADMIN_ACCOUNT` 不一致。
- [ ] `src/utils/account-rules.ts` L23–L25：`isValidEmail` 未叠加 `!hasAsciiControlChars(email)`，会放行 `\x00`–`\x08`、`\x7f` 等控制字符。
- [ ] `src/utils/storage.ts` L11–L16：`createPrefixedId` 在 `crypto.randomUUID` 不可用（非 HTTPS 局域网）时直接退化到 `Math.random()`，未优先使用 `crypto.getRandomValues`（影响人机验证 `ticket` 和 `challengeId` 不可预测性）。
- [ ] `src/services/captcha/manifest-loader.ts` L173–L181：`catch` 吞掉了 `AbortError`，无法区分主动取消与网络故障；`ManifestChallengeService` 与 `useCaptchaChallenge` 也未传入 `AbortSignal`。
- [ ] `src/components/captcha/ChallengeSheet.vue` L215：`immediate: true` watcher 初始访问 `document.activeElement` 时缺少 `typeof document !== 'undefined'` 检查。
- [ ] `src/components/todo/PlanMetaTagList.vue` L38 写「已延期」，`src/views/TodoHomeView.vue` L1052 写「已逾期」，建议统一文案。
- [ ] `src/views/LoginView.vue` L122 & `src/views/RegisterView.vue` L110：ticket 失效重开弹窗时未判断 `!captcha.isRateLimited.value`，限流时会同时弹 toast 与锁定警告；`LoginView.vue` L217 密码框占位符 `请输入密码（至少 8 字节）` 与 `account-rules.ts` L62 注释“登录不暴露密码策略边界”矛盾。
- [ ] `src/content/friends/links.ts` L31：`id: 'xauat-lab-safty-education'` 拼写笔误（`safty` -> `safety`，改前确认无外部依赖）。

### `AGENTS.md` 规范核查

- [ ] **UI 与样式（§1）**：
  - `src/components/common/AccountMenu.vue` L95–L103 硬编码了 6 处 `shadow-[0_4px_14px_rgb(0_0_0/0.1)]` / `dark:shadow-[0_6px_18px_rgb(0_0_0/0.38)]`，且 L95/L144 过渡缺少 `motion-reduce:transition-none`。
  - `src/components/captcha/ImageChallenge.vue` L213 选中角标手写字符 `✓`，未复用组件库 `<UiIcon name="check" />`。
- [ ] **注释与代码格式（§4）**：
  - 全部 89 个文件顶部双行 `//...` 文件头均完整合规。
  - `src/services/captcha/manifest-challenge-service.ts` L43–L46 存在一处 `/** ... */` 块注释，不符合“全文件统一单行 `//` 中文注释”。
  - `src/components/captcha/ChallengeSheet.vue` L3 注释写的侧边栏 `z-index`（`3100`）已过时（`src/App.vue` L198 实际使用 `var(--ui-z-header)` = `1000`）。
  - `src/components/common/StateCharacterCard.vue` L13 注释写“透明底 PNG”，实际 `public/state/` 资源为 `.webp`。
  - 以下文件多处函数/职责代码块缺少开头 `//...` 说明：`src/views/TodoHomeView.vue` L368–L470、`src/composables/use-live-clock.ts`、`src/composables/use-schedule-navigation.ts`、`src/composables/use-captcha-challenge.ts`、`src/services/captcha/captcha-gate.ts`、`src/services/captcha/manifest-challenge-service.ts`、`src/components/captcha/ChallengeSheet.vue`、`src/components/captcha/CaptchaDialog.vue`、`src/utils/password.ts`、`src/components/todo/PlanImageAttachments.vue`、`src/components/todo/PlanTagEditor.vue`、`src/components/todo/TodoEditorDrawer.vue`。
  - `src/utils/time.ts` L27–L60 混用 4 空格缩进与行尾分号（同文件其余部分为 2 空格无分号且末尾无换行）。
  - 换行符不一致：`src/repositories/account-repository.ts`、`src/types/TodoConstant.ts`、`src/utils/plan.ts` 等文件含 CRLF。

---

## 五、建议修复批次

1. **第一批（数据正确性与安全）**：H1–H9、M1–M4、M8–M9，以及 `Account.ts` / `account-rules.ts` / `storage.ts` 三处安全边界小项。
2. **第二批（核心交互与文档体验）**：H10–H14、M5–M7、M10–M15。
3. **第三批（性能、包体积与规范清理）**：P1–P4、死代码与重复逻辑清理、文案统一与 `AGENTS.md` 注释/样式规范项。
