//个人计划字段清洗与标签图片校验测试
//二期新增计划字段时同步补充用例。
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PLAN_TAG_COLOR,
  MAX_PLAN_IMAGE_COUNT,
  MAX_PLAN_TAG_COUNT,
  PLAN_STATUSES,
} from '../../types/TodoConstant'
import {
  calculateContainedDimensions,
  collectUniquePlanTags,
  createPlanImageFromUrl,
  getHexColorLuminance,
  isPlanStatus,
  isSafePlanImageSrc,
  isValidHexColor,
  normalizeHexColor,
  normalizeNote,
  normalizeTagLabel,
  normalizeTitle,
  PlanImageError,
  processPlanImageFile,
  sanitizePlanImages,
  sanitizePlanTags,
} from '../plan'

//验证标题空白折叠与清洗
describe('normalizeTitle', () => {
  it('trims leading and trailing whitespace', () => {
    expect(normalizeTitle('   写一期计划   ')).toBe('写一期计划')
  })

  it('turns pasted line breaks and tabs into a single space', () => {
    expect(normalizeTitle('第一行\r\n第二行\t第三列')).toBe('第一行 第二行 第三列')
  })

  it('collapses consecutive control whitespace into one space', () => {
    expect(normalizeTitle('A\r\n\r\n\t\tB')).toBe('A B')
  })

  it('preserves intentional multiple spaces', () => {
    expect(normalizeTitle('A  B')).toBe('A  B')
  })

  it('returns an empty string for blank input', () => {
    expect(normalizeTitle('   \r\n\t  ')).toBe('')
  })
})

//验证备注换行统一与清洗
describe('normalizeNote', () => {
  it('trims the note and normalizes CRLF to LF', () => {
    expect(normalizeNote('  第一行\r\n第二行  ')).toBe('第一行\n第二行')
  })

  it('keeps intentional blank lines', () => {
    expect(normalizeNote('A\r\n\r\nB')).toBe('A\n\nB')
  })

  it('does not remove internal tabs', () => {
    expect(normalizeNote('A\tB')).toBe('A\tB')
  })

  it('returns an empty string for blank input', () => {
    expect(normalizeNote('   \r\n  ')).toBe('')
  })
})

//验证计划四态类型守卫
describe('isPlanStatus', () => {
  it('accepts every declared plan status', () => {
    for (const status of PLAN_STATUSES) {
      expect(isPlanStatus(status)).toBe(true)
    }
  })

  it('rejects old camelCase values and non-status values', () => {
    expect(isPlanStatus('notStarted')).toBe(false)
    expect(isPlanStatus('inProgress')).toBe(false)
    expect(isPlanStatus(' in_progress')).toBe(false)
    expect(isPlanStatus('')).toBe(false)
    expect(isPlanStatus(null)).toBe(false)
    expect(isPlanStatus(undefined)).toBe(false)
    expect(isPlanStatus(0)).toBe(false)
    expect(isPlanStatus({})).toBe(false)
    expect(isPlanStatus([])).toBe(false)
  })
})

//验证标签配色与图片安全清洗工具
describe('plan tags and images helpers', () => {
  it('validates and normalizes hex colors and computes relative luminance', () => {
    expect(isValidHexColor('#2c64b8')).toBe(true)
    expect(isValidHexColor('#FFF')).toBe(false)
    expect(isValidHexColor('red')).toBe(false)

    expect(normalizeHexColor('#abc')).toBe('#AABBCC')
    expect(normalizeHexColor(' #dc2626 ')).toBe('#DC2626')
    expect(normalizeHexColor('invalid')).toBe(DEFAULT_PLAN_TAG_COLOR)

    expect(getHexColorLuminance('#FFFFFF')).toBeCloseTo(1, 3)
    expect(getHexColorLuminance('#000000')).toBeCloseTo(0, 3)
    expect(getHexColorLuminance('#FACC15')).toBeGreaterThan(0.5)
  })

  it('normalizes and deduplicates tags while enforcing maximum count', () => {
    expect(normalizeTagLabel('  紧急但不重要\r\n ')).toBe('紧急但不重要')

    const raw = [
      { id: 't1', label: '紧急但不重要', color: '#d97706' },
      { id: 't2', label: '  紧急但不重要 ', color: '#dc2626' },
      { id: 't3', label: '   ', color: '#2563eb' },
      { id: 't4', label: '自定义标签', color: 'bad-color' },
      ...Array.from({ length: MAX_PLAN_TAG_COUNT + 3 }, (_, idx) => ({
        label: `标签-${idx}`,
        color: '#2563EB',
      })),
    ]

    const sanitized = sanitizePlanTags(raw)
    expect(sanitized).toHaveLength(MAX_PLAN_TAG_COUNT)
    expect(sanitized[0]).toEqual({
      id: 't1',
      label: '紧急但不重要',
      color: '#D97706',
    })
    expect(sanitized[1]?.label).toBe('自定义标签')
    expect(sanitized[1]?.color).toBe(DEFAULT_PLAN_TAG_COLOR)
  })

  it('allows only safe bitmap data URLs and http(s) image URLs', () => {
    expect(isSafePlanImageSrc('https://example.com/demo.png')).toBe(true)
    expect(isSafePlanImageSrc('http://localhost:5173/pic.jpg')).toBe(true)
    expect(isSafePlanImageSrc('data:image/png;base64,AAAA')).toBe(true)
    expect(isSafePlanImageSrc('data:image/webp;base64,AAAA')).toBe(true)

    expect(isSafePlanImageSrc('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
    expect(isSafePlanImageSrc('javascript:alert(1)')).toBe(false)
    expect(isSafePlanImageSrc('data:text/html;base64,AAAA')).toBe(false)
    expect(isSafePlanImageSrc('')).toBe(false)
  })

  it('sanitizes and deduplicates plan images within limit', () => {
    const raw = [
      { id: 'i1', src: 'https://example.com/1.png', name: '图1' },
      { id: 'i2', src: 'https://example.com/1.png', name: '重复图' },
      { id: 'i3', src: 'javascript:alert(1)', name: '危险链接' },
      ...Array.from({ length: MAX_PLAN_IMAGE_COUNT + 2 }, (_, idx) => ({
        src: `https://example.com/pic-${idx}.jpg`,
        name: `图片 ${idx}`,
      })),
    ]

    const sanitized = sanitizePlanImages(raw)
    expect(sanitized).toHaveLength(MAX_PLAN_IMAGE_COUNT)
    expect(sanitized[0]?.src).toBe('https://example.com/1.png')
    expect(sanitized.some((item) => item.src.startsWith('javascript:'))).toBe(false)
  })

  it('collects unique tags keeping latest updated plan color', () => {
    const unique = collectUniquePlanTags([
      {
        updatedAt: 1000,
        tags: [{ id: '1', label: '紧急但不重要', color: '#D97706' }],
      },
      {
        updatedAt: 2000,
        tags: [
          { id: '2', label: '紧急但不重要', color: '#EA580C' },
          { id: '3', label: '客户需求', color: '#7C3AED' },
        ],
      },
    ])

    expect(unique).toHaveLength(2)
    expect(unique.find((t) => t.label === '紧急但不重要')?.color).toBe('#EA580C')
    expect(unique.find((t) => t.label === '客户需求')?.color).toBe('#7C3AED')
  })
})

//验证尺寸缩放、外链与本地文件处理
describe('plan image processing helpers', () => {
  it('scales image dimensions proportionally without upscaling small images', () => {
    expect(calculateContainedDimensions(800, 600, 1280)).toEqual({ width: 800, height: 600 })
    expect(calculateContainedDimensions(2560, 1280, 1280)).toEqual({ width: 1280, height: 640 })
    expect(calculateContainedDimensions(1000, 2000, 1000)).toEqual({ width: 500, height: 1000 })
  })

  it('creates PlanImage from valid http(s) URL and rejects unsafe protocols', () => {
    const img = createPlanImageFromUrl('https://cdn.example.com/uploads/design%20draft.png')
    expect(img.id).toMatch(/^img-/)
    expect(img.src).toBe('https://cdn.example.com/uploads/design%20draft.png')
    expect(img.name).toBe('design draft.png')

    expect(() => createPlanImageFromUrl('javascript:alert(1)')).toThrow(PlanImageError)
    expect(() => createPlanImageFromUrl('data:image/png;base64,AAAA')).toThrow(PlanImageError)
    expect(() => createPlanImageFromUrl('not-a-url')).toThrow(PlanImageError)
  })

  it('rejects unsupported file mime types and oversized input files', async () => {
    const svgFile = new File(['<svg></svg>'], 'icon.svg', { type: 'image/svg+xml' })
    await expect(processPlanImageFile(svgFile)).rejects.toMatchObject({
      code: 'UNSUPPORTED_TYPE',
    })

    const hugeBytes = new Uint8Array(10 * 1024 * 1024 + 10)
    const hugeFile = new File([hugeBytes], 'huge.png', { type: 'image/png' })
    await expect(processPlanImageFile(hugeFile)).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
    })
  })

  it('processes valid small bitmap files into PlanImage data URLs', async () => {
    const tinyPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'demo.png', {
      type: 'image/png',
    })
    const result = await processPlanImageFile(tinyPng)

    expect(result.id).toMatch(/^img-/)
    expect(result.name).toBe('demo.png')
    expect(result.src.startsWith('data:image/png;base64,')).toBe(true)
  })
})
