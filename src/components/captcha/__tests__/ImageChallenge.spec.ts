//ImageChallenge 九宫格纯展示组件交互、可访问性与容错测试

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import ImageChallenge from '../ImageChallenge.vue'
import type { CaptchaTile } from '@/services/captcha/types'

const SAMPLE_TILES: CaptchaTile[] = Array.from({ length: 9 }, (_, index) => ({
  id: `tile_${index + 1}`,
  src: `/captcha/tile-0${index + 1}.png`,
  alt: `验证图片 ${index + 1}`,
}))

describe('ImageChallenge', () => {
  it('renders 9 tiles, toggles aria-pressed, and emits selection and submit events', async () => {
    const wrapper = mount(ImageChallenge, {
      props: {
        prompt: '请选择所有「斜纹条纹」的图片',
        tiles: SAMPLE_TILES,
        modelValue: [],
        status: 'ready',
      },
    })

    const tiles = wrapper.findAll('button.image-challenge__tile')
    expect(tiles).toHaveLength(9)
    expect(tiles[0]?.attributes('aria-pressed')).toBe('false')

    await tiles[0]!.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([['tile_1']])

    await wrapper.setProps({ modelValue: ['tile_1', 'tile_3'] })
    expect(tiles[0]?.attributes('aria-pressed')).toBe('true')
    expect(tiles[2]?.attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('.image-challenge__check')).toHaveLength(2)

    const submitButton = wrapper.findAll('button').find((b) => b.text().trim() === '验证')
    expect(submitButton?.attributes('disabled')).toBeUndefined()
    await submitButton!.trigger('click')
    expect(wrapper.emitted('submit')).toHaveLength(1)
  })

  it('shows image fallback when an image fails to load', async () => {
    const wrapper = mount(ImageChallenge, {
      props: {
        prompt: '请选择所有「斜纹条纹」的图片',
        tiles: SAMPLE_TILES,
        modelValue: [],
        status: 'ready',
      },
    })

    const firstImg = wrapper.find('img.image-challenge__image')
    await firstImg.trigger('error')

    expect(wrapper.text()).toContain('图片加载失败')
    expect(wrapper.text()).toContain('部分图片加载失败')
  })

  it('displays countdown alert and emits reset in rate-limited mode', async () => {
    const wrapper = mount(ImageChallenge, {
      props: {
        prompt: '',
        tiles: [],
        modelValue: [],
        status: 'rate-limited',
        lockRemainingSeconds: 24,
        showReset: true,
      },
    })

    expect(wrapper.text()).toContain('24 秒')
    const resetBtn = wrapper.findAll('button').find((b) => b.text().includes('重置验证'))
    expect(resetBtn).toBeDefined()
    await resetBtn!.trigger('click')
    expect(wrapper.emitted('reset')).toHaveLength(1)
  })
})
