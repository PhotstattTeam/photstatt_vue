//Markdown 文档解析、图片路径映射与安全渲染单元测试

import { describe, expect, it } from 'vitest'

import {
  parseFrontmatter,
  parseMarkdownDoc,
  renderMarkdown,
  renderMarkdownWithToc,
  resolveDocAssetUrl,
  sanitizeDocHtml,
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
    expect(resolveDocAssetUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe('')
    expect(resolveDocAssetUrl('data:text/html,<script>alert(1)</script>')).toBe('')
    expect(resolveDocAssetUrl('//evil.com/a.png')).toBe('')
    expect(resolveDocAssetUrl('/\\evil.com/a.png')).toBe('')
    expect(resolveDocAssetUrl('https://')).toBe('')
    expect(resolveDocAssetUrl('file:///etc/passwd')).toBe('')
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

    expect(html).toContain('<h2 id="doc-heading-操作步骤">操作步骤</h2>')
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
      { id: 'doc-heading-遇到问题如何求助', text: '遇到问题如何求助', level: 2 },
      { id: 'doc-heading-官方社区', text: '官方社区', level: 3 },
      { id: 'doc-heading-官方社区-2', text: '官方社区', level: 3 },
      { id: 'doc-heading-如何反馈问题', text: '如何反馈问题', level: 2 },
    ])
    expect(html).toContain('<h2 id="doc-heading-遇到问题如何求助">遇到问题如何求助</h2>')
    expect(html).toContain('<h3 id="doc-heading-官方社区">官方社区</h3>')
    expect(html).toContain('<h3 id="doc-heading-官方社区-2">官方社区</h3>')
    expect(html).not.toContain('这只是代码块里的注释，不应进入索引</h3>')
  })

  it('prefixes heading ids so DOMPurify does not strip DOM-clobbering English headings', () => {
    const markdown = ['## Title', '## Body', '## Location', '## Submit', '## App'].join('\n\n')
    const { html, headings } = renderMarkdownWithToc(markdown)

    expect(headings.map((item) => item.id)).toEqual([
      'doc-heading-title',
      'doc-heading-body',
      'doc-heading-location',
      'doc-heading-submit',
      'doc-heading-app',
    ])
    for (const heading of headings) {
      expect(html).toContain(`<h2 id="${heading.id}">${heading.text}</h2>`)
    }
  })

  it('strips inline YAML comments while preserving quoted hashes and URL fragments', () => {
    const assets = {
      '/src/content/docs/assets/cover.png': '/assets/cover.hash.png',
    }

    const article = parseMarkdownDoc(
      '/src/content/docs/guides/commented.md',
      [
        '---',
        'title: "C# 开发指南" # 标题注释',
        "slug: 'csharp-guide' # 自定义 slug",
        'categoryId: getting_started     # 可选 getting_started | guides',
        'publishedAt: 2026-12-12         # 发布日期',
        'visibility: admin               # 仅管理员',
        'pinned: true                    # 置顶展示',
        'coverVariant: timeline          # 封面变体',
        'coverImage: ../assets/cover.png # 相对路径封面',
        '---',
        '',
        '正文内容。',
      ].join('\n'),
      { assets },
    )

    expect(article).toEqual({
      slug: 'csharp-guide',
      title: 'C# 开发指南',
      categoryId: 'getting_started',
      publishedAt: '2026-12-12',
      visibility: 'admin',
      pinned: true,
      coverImage: '/assets/cover.hash.png',
      coverVariant: 'timeline',
      content: '正文内容。',
      sourcePath: '/src/content/docs/guides/commented.md',
    })

    const withFragment = parseMarkdownDoc(
      '/src/content/docs/guides/fragment.md',
      [
        '---',
        'title: 含片段外链',
        'coverImage: https://example.com/cover.png#v1 # 外链注释',
        '---',
        '',
        '正文。',
      ].join('\n'),
    )
    expect(withFragment?.coverImage).toBe('https://example.com/cover.png#v1')
  })

  it('handles malformed percent-encoding in image paths without throwing', () => {
    const assets = {
      '/src/content/docs/assets/shot.png': '/assets/shot.123.png',
    }

    expect(() =>
      resolveDocAssetUrl('./bad%zz.png', {
        sourcePath: '/src/content/docs/guide.md',
        assets,
      }),
    ).not.toThrow()
    expect(
      resolveDocAssetUrl('./bad%zz.png', {
        sourcePath: '/src/content/docs/guide.md',
        assets,
      }),
    ).toBe('./bad%zz.png')

    const parsed = parseMarkdownDoc(
      '/src/content/docs/guides/bad-cover.md',
      ['---', 'title: 异常图片路径', 'coverImage: ./bad%zz.png', '---', '', '![坏图](./100%_done.png)'].join(
        '\n',
      ),
      { assets },
    )
    expect(parsed?.coverImage).toBe('./bad%zz.png')

    //markdown-it 会把孤立 % 转为 %25，但两字节十六进制非法 UTF-8 序列（如 %FF）会原样传入 resolveDocAssetUrl
    const rendered = renderMarkdownWithToc('![坏图](./bad%zz.png)\n\n![残缺编码](./%FF.png)', {
      sourcePath: '/src/content/docs/guide.md',
      assets,
    })
    expect(rendered.html).toContain('src="./bad%25zz.png"')
    expect(rendered.html).toContain('src="./%FF.png"')
  })

  it('guarantees globally unique heading anchor ids even when headings already end with numeric suffixes', () => {
    const markdown = ['## A', '', '## A-2', '', '## A', '', '## Section 4', '', '## ???'].join('\n')
    const { html, headings } = renderMarkdownWithToc(markdown)

    expect(headings.map((item) => item.id)).toEqual([
      'doc-heading-a',
      'doc-heading-a-2',
      'doc-heading-a-3',
      'doc-heading-section-4',
      'doc-heading-section-5',
    ])
    expect(new Set(headings.map((item) => item.id)).size).toBe(headings.length)
    expect(html).toContain('<h2 id="doc-heading-a">A</h2>')
    expect(html).toContain('<h2 id="doc-heading-a-2">A-2</h2>')
    expect(html).toContain('<h2 id="doc-heading-a-3">A</h2>')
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

  it('blocks backslash protocol-relative URLs, drops empty image tags, and hardens direct HTML via sanitizeDocHtml', () => {
    expect(resolveDocAssetUrl('\\\\evil.example.com/a.png')).toBe('')
    expect(renderMarkdown('![坏图](javascript:alert(1))')).not.toContain('<img')

    const sanitized = sanitizeDocHtml(
      '<a href="https://example.com" target="_blank">ok</a>' +
        '<a href="//evil.example.com">bad</a>' +
        '<img src="data:image/svg+xml;base64,PHN2Zz4=">' +
        '<h2 id="custom-hijack">Title</h2>' +
        '<h2 id="doc-heading-safe">Safe</h2>',
    )
    expect(sanitized).toContain('rel="noopener noreferrer"')
    expect(sanitized).not.toContain('evil.example.com')
    expect(sanitized).not.toContain('data:image/svg+xml')
    expect(sanitized).not.toContain('id="custom-hijack"')
    expect(sanitized).toContain('id="doc-heading-safe"')
  })

  it('prevents ReDoS on unclosed link brackets, strips empty hrefs, and blocks forms/svg/style/non-blank targets', () => {
    const start = performance.now()
    const stripped = stripMarkdownForWordCount(`[a](${'x'.repeat(500)}`)
    const elapsedMs = performance.now() - start
    expect(stripped.length).toBeGreaterThan(0)
    expect(elapsedMs).toBeLessThan(200)

    const protocolRelativeRendered = renderMarkdown('[坏链](//evil.example.com/path)')
    expect(protocolRelativeRendered).not.toContain('href=""')
    expect(protocolRelativeRendered).not.toContain('evil.example.com')

    const hardened = sanitizeDocHtml(
      '<form action="https://evil.com"><input name="pw"><button>Go</button></form>' +
        '<svg><circle r="10"></circle></svg>' +
        '<div style="position:fixed;inset:0">overlay</div>' +
        '<a href="https://example.com" target="other">link</a>' +
        '<a href="">empty</a>',
    )
    expect(hardened).not.toContain('<form')
    expect(hardened).not.toContain('<input')
    expect(hardened).not.toContain('<button')
    expect(hardened).not.toContain('<svg')
    expect(hardened).not.toContain('style=')
    expect(hardened).not.toContain('target="other"')
    expect(hardened).not.toContain('href=""')
  })
})
