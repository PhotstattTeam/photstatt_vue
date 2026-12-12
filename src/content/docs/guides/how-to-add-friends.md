---
title: 如何正确的添加友站链接
categoryId: guides
publishedAt: 2026-12-12
visibility: admin
pinned: false
coverVariant: grid
---

本文档面向系统管理员，说明如何在 Photstatt「友情链接」页面（`/friends`）中正确新增、修改、排序、临时停用与移除友站链接卡片。

## 快速新增一条友站链接

友情链接采用单文件集中配置机制，维护站点时无需改动 Vue 组件或路由文件：

1. 打开配置文件 `src/content/friends/links.ts`。
2. 在 `FRIEND_LINKS` 数组中追加一条站点对象。
3. 保存后开发服务器会自动热更新，访问 `/friends` 即可看到居中竖排展示的新友站卡片。

### 标准配置示例

```ts
export const FRIEND_LINKS: readonly FriendLinkItem[] = [
  {
    id: 'xauat-ios-club',
    name: '西安建筑科技大学iOS众创空间俱乐部',
    description:
      '由Apple公司资金支持，受南山书院和西安建筑科技大学大学生创新创业实践中心指导的学术型学生团体，致力于iOS开发技术交流与创新实践。',
    href: 'https://www.xauat.site/',
    avatar: 'https://www.xauat.site/assets/iOS_Club_LOGO.png',
  },
]
```

## 字段说明（FriendLinkItem）

配置项类型定义位于 `src/types/Friends.ts`，各字段含义如下：

| 字段名 | 是否必填 | 类型 / 格式 | 说明 |
| --- | --- | --- | --- |
| `id` | 必填 | 唯一字符串 | 卡片渲染键，建议采用英文短横线命名（如 `xauat-ios-club`），不可重复 |
| `name` | 必填 | 字符串 | 友站名称，显示在卡片图标下方 |
| `description` | 必填 | 字符串 | 友站简介，居中换行展示在站名下方 |
| `href` | 建议填写 | `https://` 或 `http://` | 点击卡片后在新标签页打开的目标网址；留空时自动降级为不可点击占位卡 |
| `avatar` | 可选 | 外链或 `/public` 根路径 | 站点 Logo 图标，按 `object-fit: contain` 等比居中显示 |
| `pinned` | 可选 | `boolean` | 设为 `true` 时排在列表最前，默认 `false` |
| `disabled` | 可选 | `boolean` | 设为 `true` 时临时停用跳转并降级为虚线占位卡 |

## 图标配置与安全校验

### 站点图标来源建议

- **本地静态图片（推荐）**：将 Logo 图片放到 `public/friends/` 目录（例如 `public/friends/demo.png`），在配置中填写 `avatar: '/friends/demo.png'`，避免受第三方图床跨域或防盗链影响。
- **外部直链图片**：直接填写对方稳定的 `https://` 图标地址（优先选择方形或透明底 PNG/SVG）。
- **无图或加载失败容错**：未填写 `avatar` 或外链图片加载失败时，卡片会自动隐藏破损图像并保留统一顶部图标留白区，确保整行站名与简介依然对齐。

### 链接与图标协议安全规则

`src/utils/friends.ts` 在渲染前会对配置地址执行严格协议校验：

- `href` 仅放行 `http://` 与 `https://` 协议；填写相对路径或 `javascript:` 等非安全协议时，卡片会自动降级为不可点击的占位态。
- `avatar` 仅放行单斜杠站内路径（如 `/friends/logo.png`）、`http(s)://` 外链与 `data:image/` 图片数据地址，拒绝协议相对路径（`//...`）与脚本协议。
- 所有可点击友站卡片均固定附带 `target="_blank"` 与 `rel="noopener noreferrer"`，防止新开标签页反向操作本站窗口。

## 排序、临时下线与删除

### 调整展示顺序

- 页面默认将 `pinned: true` 的友站置顶；
- 同级（同为置顶或同为普通）的友站严格按照 `FRIEND_LINKS` 数组中的书写先后顺序展示，直接上下移动对象即可调整位置。

### 临时停用与彻底移除

- **临时停用**：保留原对象，追加 `disabled: true`，卡片会切换为虚线占位态且不可点击，方便后续一键恢复。
- **彻底删除**：直接从 `FRIEND_LINKS` 数组中移除对应对象即可。

> **提交前自检**：修改完 `src/content/friends/links.ts` 后，建议执行 `npm run type-check && npm run lint && npm run test:unit -- --run` 确认类型、代码规范与单元测试全部通过。
