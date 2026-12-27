//PlanTagBadge 按钮语义与键盘交互单元测试

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PlanTagBadge from '../PlanTagBadge.vue'

describe('PlanTagBadge.vue', () => {
  it('renders a native button when clickable without close action', async () => {
    const wrapper = mount(PlanTagBadge, {
      props: {
        label: '紧急且重要',
        color: '#DC2626',
        clickable: true,
        active: true,
      },
    })

    expect(wrapper.element.tagName).toBe('BUTTON')
    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('aria-pressed')).toBe('true')

    await wrapper.trigger('click')
    expect(wrapper.emitted('click')).toHaveLength(1)
    wrapper.unmount()
  })

  it('uses sibling native buttons when both clickable and closable, so close button keyboard events are not hijacked', async () => {
    const wrapper = mount(PlanTagBadge, {
      props: {
        label: '设计评审',
        color: '#7C3AED',
        clickable: true,
        closable: true,
        active: false,
      },
    })

    //外层容器是非交互布局元素，避免 role="button" 内嵌原生 button
    expect(wrapper.element.tagName).toBe('SPAN')
    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('tabindex')).toBeUndefined()

    const triggerBtn = wrapper.find('button.plan-tag__trigger')
    const closeBtn = wrapper.find('button.ui-tag__close')
    expect(triggerBtn.exists()).toBe(true)
    expect(closeBtn.exists()).toBe(true)
    expect(triggerBtn.element.contains(closeBtn.element)).toBe(false)

    //焦点在关闭按钮上按 Enter / Space 不应被外层阻止默认激活，也不应误触发主 click 事件
    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    closeBtn.element.dispatchEvent(enterEvent)
    expect(enterEvent.defaultPrevented).toBe(false)
    expect(wrapper.emitted('click')).toBeUndefined()

    const spaceEvent = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    })
    closeBtn.element.dispatchEvent(spaceEvent)
    expect(spaceEvent.defaultPrevented).toBe(false)
    expect(wrapper.emitted('click')).toBeUndefined()

    //点击关闭按钮只触发 close，不冒泡触发 click
    await closeBtn.trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.emitted('click')).toBeUndefined()

    //点击主体按钮只触发一次 click
    await triggerBtn.trigger('click')
    expect(wrapper.emitted('click')).toHaveLength(1)

    wrapper.unmount()
  })
})
