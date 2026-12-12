---
title: 如何正确添加文档
categoryId: guides
publishedAt: 2026-12-12
visibility: admin
pinned: true
coverVariant: blueprint
---

本文档面向系统管理员，说明如何在 Photstatt 帮助文档中心新增、编辑、控制可见性与删除 Markdown 文档。

## 快速新增一篇文档

帮助文档采用目录自动扫描机制，无需改动路由或 TypeScript 业务代码：

1. 在 `src/content/docs/` 下新建任意 `.md` 文件（例如 `src/content/docs/guides/my-guide.md`）。
2. 在文件顶部编写 YAML Frontmatter 元信息，下面直接书写标准 Markdown 正文。
3. 保存后开发服务器会自动识别并展示在 `/docs` 页面中；删除对应 `.md` 文件即可下线文档。

### 标准文档模板

```markdown
---
title: 我的操作指南
categoryId: getting_started
publishedAt: 2026-12-12
visibility: all
pinned: false
coverVariant: timeline
coverImage: ./assets/cover.png
---

## 第一步

这里编写正文内容，支持 **加粗**、列表、表格、代码块和插图。

### 补充说明

使用二级与三级标题后，阅读页右侧会自动生成「本页面索引」。
```

## Frontmatter 字段说明

| 字段名 | 是否必填 | 可选值 / 格式 | 说明 |
| --- | --- | --- | --- |
| `title` | 建议填写 | 字符串 | 文档标题；未填写时自动提取正文首个 `# 一级标题` 或文件名 |
| `slug` | 可选 | 英文/数字短横线 | 访问路由 `/docs/<slug>`；默认使用去掉 `.md` 后的文件名 |
| `categoryId` | 建议填写 | `getting_started` / `guides` | 所属左侧目录分类；文件放在同名子目录下时可省略 |
| `publishedAt` | 建议填写 | `YYYY-MM-DD` | 发布日期，决定列表排序（置顶优先，其次按日期倒序） |
| `visibility` | 可选 | `all` / `admin` | 阅读权限，默认为 `all`；设为 `admin` 仅系统管理员可见 |
| `pinned` | 可选 | `true` / `false` | 是否置顶展示 |
| `coverVariant` | 可选 | `blueprint` / `grid` / `timeline` / `shield` / `filter` / `insights` | 无外部封面图时的内置几何封面样式 |
| `coverImage` | 可选 | 相对路径 / `/public` 路径 / `https://` | 自定义封面图，加载失败自动回退到内置几何封面 |

## 编写正文与右侧「本页面索引」

### 标题层级规范

- 顶部文档主标题已经由 `title` 渲染，正文中建议从 `##`（二级标题）和 `###`（三级标题）开始组织章节。
- 阅读页会自动从正文提取 `h1`–`h4` 标题，在右侧生成「本页面索引」大纲导航，并自动忽略代码块中的 `#` 注释行。
- 当正文存在多级标题时，右侧索引会自动按文章内最高级别做相对缩进，滚动正文时自动高亮当前阅读章节。

### 添加正文图片

支持三种方式插入图片，渲染时均会自动懒加载并适配页面宽度：

- **同目录相对路径（推荐）**：将图片放到 `src/content/docs/assets/`，在 Markdown 中写 `![界面截图](./assets/example.png)`（放在子目录中的文档写 `../assets/example.png`），Vite 构建时会自动打包并生成带哈希的地址。
- **`public/` 静态路径**：将图片放到 `public/docs/`，在 Markdown 中写 `![说明](/docs/example.png)`。
- **外部图床链接**：直接写 `![说明](https://example.com/image.png)`。

## 权限控制与安全提醒

### 设置仅管理员可见

在 Frontmatter 中添加 `visibility: admin` 后：

- 系统管理员登录后，在列表卡片与正文顶部会看到「仅管理员」标签，可正常查阅。
- 普通用户的目录与列表会自动过滤该文档；即使直接访问该文档链接，也会被拦截并展示 403 无访问权限页面。

> **一期静态打包安全提示**：当前 Phase 1 阶段所有 `.md` 文件都会打包进前端静态资源中，前端权限过滤仅用于界面分层与演示流程验证，**切勿在前端仓库的 Markdown 中写入密钥、内部接口凭证或高度机密信息**。敏感文档请等待二期接入后端文档服务后再交由服务端鉴权下发。

## 扩展新的文档分类

如果现有的「快速上手（`getting_started`）」与「功能指南（`guides`）」不够用，只需同步修改两处配置：

1. 在 `src/types/Docs.ts` 的 `DOC_CATEGORY_IDS` 常量数组中添加新分类标识。
2. 在 `src/content/docs/categories.ts` 的 `DOC_CATEGORIES` 中补充对应的 `id`、`label`、`description` 与 `order`。

左侧目录树会自动按配置动态分组，无需改动任何视图组件。
