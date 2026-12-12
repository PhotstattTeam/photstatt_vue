//Markdown 文档解析、图片路径映射与安全渲染单元测试

import { describe, expect, it } from 'vitest'

import {
  parseFrontmatter,
  parseMarkdownDoc,
  renderMarkdown,
  renderMarkdownWithToc,
  resolveDocAssetUrl,
  stripMarkdownForWordCount,
} from '../markdown'

describe('markdown utils', () => {
  it('parses YAML frontmatter with quotes, comments and CRLF line endings', () => {
    const raw = [
      '---',
      '# 注释行应被忽略',
      'title: "个人计划快速上手"',
      "categoryId: 'getting_started'",
      'publishedAt: 2026-12-12',
      'pinned: true',
      'coverVariant: timeline',
      '---',
      '',
      '## 第一步',
      '创建你的第一条计划。',
    ].join('\r\n')

    const parsed = parseFrontmatter(raw)
    expect(parsed.attributes).toEqual({
      title: '个人计划快速上手',
      categoryId: 'getting_started',
      publishedAt: '2026-12-12',
      pinned: 'true',
      coverVariant: 'timeline',
    })
    expect(parsed.body).toBe('## 第一步\n创建你的第一条计划。')
  })

  it('derives slug, heading title, category and relative cover image from markdown file', () => {
    const assets = {
      '/src/content/docs/assets/cover.png': '/assets/cover.hash.png',
    }

    const article = parseMarkdownDoc(
      '/src/content/docs/getting_started/first-plan.md',
      [
        '---',
        'publishedAt: 2026-12-10',
        'coverImage: ../assets/cover.png',
        '---',
        '',
        '# 从零开始',
        '',
        '正文内容。',
      ].join('\n'),
      { assets },
    )

    expect(article).toEqual({
      slug: 'first-plan',
      title: '从零开始',
      categoryId: 'getting_started',
      publishedAt: '2026-12-10',
      visibility: 'all',
      pinned: undefined,
      coverImage: '/assets/cover.hash.png',
      coverVariant: 'blueprint',
      content: '正文内容。',
      sourcePath: '/src/content/docs/getting_started/first-plan.md',
    })

    const adminArticle = parseMarkdownDoc(
      '/src/content/docs/guides/admin-doc.md',
      ['---', 'title: 管理员文档', 'visibility: admin', '---', '', '仅管理员可见。'].join('\n'),
    )
    expect(adminArticle?.visibility).toBe('admin')
  })

  it('resolves relative, root, external and blocks unsafe asset protocols', () => {
    const assets = {
      '/src/content/docs/assets/shot.png': '/assets/shot.123.png',
    }

    expect(
      resolveDocAssetUrl('./assets/shot.png', {
        sourcePath: '/src/content/docs/guide.md',
        assets,
      }),
    ).toBe('/assets/shot.123.png')

    expect(resolveDocAssetUrl('/docs/pic.png', { baseUrl: '/app/' })).toBe('/app/docs/pic.png')
    expect(resolveDocAssetUrl('https://example.com/a.png')).toBe('https://example.com/a.png')
    expect(resolveDocAssetUrl('javascript:alert(1)')).toBe('')
  })

  it('renders Markdown to sanitized HTML with resolved images, safe external links and XSS protection', () => {
    const markdown = [
      '## 操作步骤',
      '',
      '访问 [官网](https://example.com) 并查看截图：',
      '',
      '![示例图](./assets/demo.png)',
      '',
      '<script>alert("xss")</script>',
      '[危险链接](javascript:alert(1))',
    ].join('\n')

    const html = renderMarkdown(markdown, {
      sourcePath: '/src/content/docs/demo.md',
      assets: {
        '/src/content/docs/assets/demo.png': '/built/demo.png',
      },
    })

    expect(html).toContain('<h2 id="操作步骤">操作步骤</h2>')
    expect(html).toContain('src="/built/demo.png"')
    expect(html).toContain('loading="lazy"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('href="javascript:')
  })

  it('extracts headings for TOC, deduplicates anchor ids and ignores code block comments', () => {
    const markdown = [
      '## 遇到问题如何求助',
      '',
      '### 官方社区',
      '',
      '```bash',
      '# 这只是代码块里的注释，不应进入索引',
      'echo "hello"',
      '```',
      '',
      '### 官方社区',
      '',
      '## 如何反馈问题',
    ].join('\n')

    const { html, headings } = renderMarkdownWithToc(markdown)

    expect(headings).toEqual([
      { id: '遇到问题如何求助', text: '遇到问题如何求助', level: 2 },
      { id: '官方社区', text: '官方社区', level: 3 },
      { id: '官方社区-2', text: '官方社区', level: 3 },
      { id: '如何反馈问题', text: '如何反馈问题', level: 2 },
    ])
    expect(html).toContain('<h2 id="遇到问题如何求助">遇到问题如何求助</h2>')
    expect(html).toContain('<h3 id="官方社区">官方社区</h3>')
    expect(html).toContain('<h3 id="官方社区-2">官方社区</h3>')
    expect(html).not.toContain('这只是代码块里的注释，不应进入索引</h3>')
  })

  it('strips Markdown syntax noise before word counting', () => {
    const stripped = stripMarkdownForWordCount(
      '# 标题\n\n查看 [文档](https://example.com) 和 ![截图](./a.png) `v1.0`',
    )
    expect(stripped).not.toContain('https://example.com')
    expect(stripped).not.toContain('./a.png')
    expect(stripped).toContain('标题')
    expect(stripped).toContain('文档')
    expect(stripped).toContain('v1.0')
  })
})
