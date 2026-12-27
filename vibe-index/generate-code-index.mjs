//离线扫描 src/ 目录并生成供 Agent 分段读取的代码索引（vibe-index/code-index.md）
//支持 --check 参数校验索引是否过期，不修改任何源码文件

import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..')
const SRC_DIR = path.join(ROOT_DIR, 'src')
const OUTPUT_PATH = path.join(SCRIPT_DIR, 'code-index.md')

const ALLOWED_EXTENSIONS = new Set(['.vue', '.ts', '.css'])
const MAX_EXPORTS_SHOWN = 6

const GROUP_ORDER = [
  'entry',
  'views',
  'components',
  'stores',
  'composables',
  'repositories',
  'services',
  'router',
  'types',
  'utils',
  'content',
  'styles',
]

const GROUP_TITLES = {
  entry: '入口与根组件',
  views: '页面视图 (src/views)',
  components: '业务与通用组件 (src/components)',
  stores: '状态管理 (src/stores)',
  composables: '组合式函数 (src/composables)',
  repositories: '仓储层 (src/repositories)',
  services: '领域服务 (src/services)',
  router: '路由与守卫 (src/router)',
  types: '类型定义 (src/types)',
  utils: '工具函数 (src/utils)',
  content: '静态内容配置 (src/content)',
  styles: '样式入口 (src/styles)',
}

function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/')
}

function collectSourceFiles(dir) {
  const results = []
  const entries = fs.readdirSync(dir, { withFileTypes: true })

  for (const entry of entries) {
    if (entry.name === '__tests__') continue
    const fullPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath))
      continue
    }

    if (!entry.isFile()) continue
    const ext = path.extname(entry.name)
    if (!ALLOWED_EXTENSIONS.has(ext)) continue
    if (/\.(spec|test)\.[a-z]+$/i.test(entry.name)) continue

    results.push(fullPath)
  }

  return results
}

function cleanCommentText(raw) {
  return raw
    .replace(/^\/\*\*?/, '')
    .replace(/\*\/$/, '')
    .replace(/^<!--/, '')
    .replace(/-->$/, '')
    .replace(/^\/\/+/, '')
    .replace(/^\s*\*\s?/, '')
    .trim()
}

function escapeMarkdownCell(text) {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim()
}

function extractCommentFromLines(lines, startIndex) {
  const limit = Math.min(lines.length, startIndex + 5)

  for (let i = startIndex; i < limit; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue

    if (trimmed.startsWith('//')) {
      const text = cleanCommentText(trimmed)
      if (text) return text
      continue
    }

    if (trimmed.startsWith('/*')) {
      const inline = cleanCommentText(trimmed)
      if (inline) return inline
      for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
        const inner = cleanCommentText(lines[j].trim())
        if (inner) return inner
        if (lines[j].includes('*/')) break
      }
      return ''
    }

    if (trimmed.startsWith('<!--')) {
      const text = cleanCommentText(trimmed)
      if (text) return text
      continue
    }

    break
  }

  return ''
}

function parseVueSections(lines) {
  const sections = []
  let active = null
  let templateDepth = 0

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1
    const line = lines[i]
    const trimmed = line.trim()

    if (!active) {
      const openMatch = line.match(/^<(script|template|style)(\s[^>]*)?>/)
      if (openMatch) {
        const tag = openMatch[1]
        const attrs = openMatch[2] || ''
        const label = tag === 'script' && /\bsetup\b/.test(attrs) ? 'script' : tag

        if (line.includes(`</${tag}>`)) {
          sections.push({ tag: label, start: lineNo, end: lineNo })
        } else {
          active = { tag, label, start: lineNo }
          if (tag === 'template') templateDepth = 1
        }
      }
      continue
    }

    if (active.tag === 'template') {
      const opens = (trimmed.match(/<template(?:\s[^>]*)?(?<!\/)>/g) || []).length
      const closes = (trimmed.match(/<\/template>/g) || []).length
      templateDepth += opens - closes

      if (templateDepth <= 0) {
        sections.push({ tag: active.label, start: active.start, end: lineNo })
        active = null
        templateDepth = 0
      }
      continue
    }

    if (new RegExp(`^</${active.tag}>`).test(trimmed)) {
      sections.push({ tag: active.label, start: active.start, end: lineNo })
      active = null
    }
  }

  if (active) {
    sections.push({ tag: active.label, start: active.start, end: lines.length })
  }

  return sections
}

function extractVueSummary(lines, sections) {
  const leading = extractCommentFromLines(lines, 0)
  if (leading) return leading

  const firstScript = sections.find((section) => section.tag === 'script')
  if (firstScript) {
    const inScript = extractCommentFromLines(lines, firstScript.start)
    if (inScript) return inScript
  }

  return '（无文件头说明）'
}

function extractTsSummary(lines) {
  const leading = extractCommentFromLines(lines, 0)
  if (leading) return leading

  for (let i = 0; i < Math.min(lines.length, 30); i++) {
    if (lines[i].trim().startsWith('/**')) {
      const jsdoc = extractCommentFromLines(lines, i)
      if (jsdoc) return jsdoc
    }
  }

  return '（无文件头说明）'
}

function extractTsExports(content) {
  const names = []
  const seen = new Set()

  const addName = (name) => {
    if (!name || seen.has(name)) return
    seen.add(name)
    names.push(name)
  }

  const declPattern =
    /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm
  let match = declPattern.exec(content)
  while (match) {
    addName(match[1])
    match = declPattern.exec(content)
  }

  const namedListPattern = /^export\s+(?:type\s+)?\{([^}]+)\}/gm
  match = namedListPattern.exec(content)
  while (match) {
    const items = match[1].split(',')
    for (const item of items) {
      const cleaned = item
        .replace(/\/\/.*$/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*type\s+/, '')
        .trim()
      if (!cleaned) continue
      const parts = cleaned.split(/\s+as\s+/)
      addName((parts[1] || parts[0]).trim())
    }
    match = namedListPattern.exec(content)
  }

  if (/^export\s+default\b/m.test(content) && names.length === 0) {
    addName('default')
  }

  return names
}

function formatExports(names) {
  if (names.length === 0) return '无显式导出'
  if (names.length <= MAX_EXPORTS_SHOWN) {
    return `exports: ${names.join(', ')}`
  }
  const visible = names.slice(0, MAX_EXPORTS_SHOWN).join(', ')
  return `exports: ${visible} (+${names.length - MAX_EXPORTS_SHOWN})`
}

function resolveGroup(relPath) {
  const parts = relPath.split('/')
  if (parts.length <= 2) return 'entry'
  const topDir = parts[1]
  return GROUP_ORDER.includes(topDir) ? topDir : 'entry'
}

function analyzeFile(fullPath) {
  const relPath = toPosixPath(path.relative(ROOT_DIR, fullPath))
  const ext = path.extname(fullPath)
  const content = fs.readFileSync(fullPath, 'utf8')
  const normalized = content.replace(/\r\n/g, '\n')
  const lines = normalized.endsWith('\n')
    ? normalized.slice(0, -1).split('\n')
    : normalized.split('\n')
  const lineCount = lines.length

  let summary = ''
  let detail = ''

  if (ext === '.vue') {
    const sections = parseVueSections(lines)
    summary = extractVueSummary(lines, sections)
    const sectionText = sections.map((s) => `${s.tag}:${s.start}-${s.end}`).join(', ')
    detail = `${lineCount} (${sectionText})`
  } else if (ext === '.ts') {
    summary = extractTsSummary(lines)
    const exportsList = extractTsExports(normalized)
    detail = `${lineCount} (${formatExports(exportsList)})`
  } else {
    summary = extractCommentFromLines(lines, 0) || '样式文件'
    detail = `${lineCount} (style)`
  }

  return {
    relPath,
    ext,
    group: resolveGroup(relPath),
    summary: escapeMarkdownCell(summary),
    detail: escapeMarkdownCell(detail),
    lineCount,
  }
}

function buildMarkdown(records) {
  const grouped = new Map()
  for (const key of GROUP_ORDER) {
    grouped.set(key, [])
  }

  for (const record of records) {
    grouped.get(record.group).push(record)
  }

  const vueCount = records.filter((r) => r.ext === '.vue').length
  const tsCount = records.filter((r) => r.ext === '.ts').length
  const cssCount = records.filter((r) => r.ext === '.css').length
  const totalLines = records.reduce((sum, r) => sum + r.lineCount, 0)

  const out = [
    '# Vibe Code Index',
    '',
    '> 由 `npm run index:gen`（`vibe-index/generate-code-index.mjs`）离线扫描 `src/` 自动生成，请勿手工编辑。',
    `> 收录业务源码 **${records.length}** 个（\`.vue\` ${vueCount} / \`.ts\` ${tsCount} / \`.css\` ${cssCount}，共 ${totalLines} 行，不含 \`__tests__\`）。`,
    '',
    '## Agent 读取指南',
    '',
    '- 定位文件前先查本表，缩小到具体文件后再打开源码。',
    '- 读取 `.vue` 文件时按表中行号分段传入 `StartLine` / `EndLine`：只改内部逻辑且不改模板绑定时只读 `script` 段；涉及模板绑定、事件或结构联动时补读 `template` 段；只调样式时读 `style` 段。',
    '- 新增/删除业务文件或大幅调整 `.vue` 分段行号后，执行 `npm run index:gen` 刷新索引；执行 `npm run index:check` 可校验索引是否过期。',
    '',
  ]

  for (const groupKey of GROUP_ORDER) {
    const items = grouped.get(groupKey)
    if (!items || items.length === 0) continue

    items.sort((a, b) => a.relPath.localeCompare(b.relPath))
    out.push(`## ${GROUP_TITLES[groupKey]}`)
    out.push('')
    out.push('| 文件 | 职责 | 行数 / 分段或导出 |')
    out.push('| --- | --- | --- |')

    for (const item of items) {
      out.push(`| \`${item.relPath}\` | ${item.summary} | ${item.detail} |`)
    }

    out.push('')
  }

  return `${out.join('\n').trimEnd()}\n`
}

function main() {
  const isCheckMode = process.argv.includes('--check')
  const files = collectSourceFiles(SRC_DIR)
  const records = files.map(analyzeFile)
  const nextMarkdown = buildMarkdown(records)

  if (isCheckMode) {
    if (!fs.existsSync(OUTPUT_PATH)) {
      console.error('[vibe-index] 索引文件不存在，请先运行: npm run index:gen')
      process.exit(1)
    }

    const currentMarkdown = fs.readFileSync(OUTPUT_PATH, 'utf8').replace(/\r\n/g, '\n')
    if (currentMarkdown !== nextMarkdown) {
      console.error('[vibe-index] 索引已过期，请运行: npm run index:gen')
      process.exit(1)
    }

    console.log(`[vibe-index] 索引已是最新（${records.length} 个文件）。`)
    return
  }

  fs.mkdirSync(SCRIPT_DIR, { recursive: true })
  fs.writeFileSync(OUTPUT_PATH, nextMarkdown, 'utf8')
  console.log(
    `[vibe-index] 已生成 ${toPosixPath(path.relative(ROOT_DIR, OUTPUT_PATH))}（收录 ${records.length} 个文件）。`,
  )
}

main()
