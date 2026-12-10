//状态人物氛围容器与破框双模式单元测试

import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { UiConfigProvider } from 'photstatt-ui'
import { describe, expect, it } from 'vitest'

import StateCharacterCard from '../StateCharacterCard.vue'

//验证内框与破框双模式渲染
describe('StateCharacterCard', () => {
  it('renders framed mode with encoded state artwork, ambient glow and actions slot', () => {
    const Host = defineComponent({
      setup() {
        return () =>
          h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
            h(
              StateCharacterCard,
              {
                state: 'not_found',
                eyebrow: 'EMPTY',
                title: '没有命中项',
                description: '貌似并没有与之相匹配的项目呢',
              },
              {
                actions: () => h('button', { type: 'button', class: 'test-action' }, '清空筛选'),
              },
            ),
          )
      },
    })

    const wrapper = mount(Host)
    expect(wrapper.find('.state-character--framed').exists()).toBe(true)
    expect(wrapper.find('.state-character--tone-accent').exists()).toBe(true)
    expect(wrapper.find('.state-character__glow').exists()).toBe(true)
    expect(wrapper.find('.state-character__image').attributes('src')).toBe(
      '/state/NotFound-ren%20.jpg',
    )
    expect(wrapper.text()).toContain('貌似并没有与之相匹配的项目呢')
    expect(wrapper.find('.test-action').text()).toBe('清空筛选')
    wrapper.unmount()
  })

  it('supports cutout pop-out mode and custom sprite override for transparent PNGs', () => {
    const Host = defineComponent({
      setup() {
        return () =>
          h(UiConfigProvider, { theme: 'dark', locale: 'zh-CN' }, () =>
            h(StateCharacterCard, {
              state: 'internal_server_error',
              spriteMode: 'cutout',
              imageSrc: '/state/custom-mascot.png',
              tone: 'danger',
            }),
          )
      },
    })

    const wrapper = mount(Host)
    expect(wrapper.find('.state-character--cutout').exists()).toBe(true)
    expect(wrapper.find('.state-character--tone-danger').exists()).toBe(true)
    expect(wrapper.find('.state-character__image').attributes('src')).toBe(
      '/state/custom-mascot.png',
    )
    wrapper.unmount()
  })
})
