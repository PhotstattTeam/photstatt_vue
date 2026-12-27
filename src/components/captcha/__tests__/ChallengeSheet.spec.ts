//ChallengeSheet 焦点陷阱、Escape 拦截与背景隔离单元测试

import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import ChallengeSheet from '../ChallengeSheet.vue'

describe('ChallengeSheet.vue', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.documentElement.style.overflow = ''
    document.body.style.overflow = ''
  })

  it('traps Shift+Tab from panel root, cycles focus, locks background, intercepts Escape, and restores focus on close', async () => {
    const appRoot = document.createElement('div')
    appRoot.id = 'app'
    const openerBtn = document.createElement('button')
    openerBtn.type = 'button'
    openerBtn.textContent = '打开验证'
    appRoot.appendChild(openerBtn)
    document.body.appendChild(appRoot)

    openerBtn.focus()
    expect(document.activeElement).toBe(openerBtn)

    const wrapper = mount(ChallengeSheet, {
      attachTo: appRoot,
      props: {
        show: true,
        title: '请完成人机验证',
      },
      slots: {
        default: `
          <button type="button" class="inner-first">选项一</button>
          <button type="button" class="inner-last">提交验证</button>
        `,
      },
    })
    await nextTick()

    const panel = document.body.querySelector<HTMLElement>('.challenge-sheet__panel')
    const cancelBtn = document.body.querySelector<HTMLButtonElement>('.challenge-sheet__panel header button')
    const lastBtn = document.body.querySelector<HTMLButtonElement>('.inner-last')
    expect(panel).not.toBeNull()
    expect(cancelBtn).not.toBeNull()
    expect(lastBtn).not.toBeNull()

    //打开后背景容器被隔离，html 与 body 均锁定滚动，焦点落在面板自身
    expect(appRoot.hasAttribute('inert')).toBe(true)
    expect(appRoot.getAttribute('aria-hidden')).toBe('true')
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.activeElement).toBe(panel)

    //初始焦点在面板上按 Shift+Tab 不得逃逸，应直接落到弹窗最后一个可聚焦按钮
    const shiftTabFromPanel = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(shiftTabFromPanel)
    expect(shiftTabFromPanel.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(lastBtn)

    //在最后一个按钮按 Tab 循环回第一个按钮（取消按钮）
    const tabFromLast = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(tabFromLast)
    expect(tabFromLast.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(cancelBtn)

    //在第一个按钮按 Shift+Tab 循环回最后一个按钮
    const shiftTabFromFirst = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(shiftTabFromFirst)
    expect(shiftTabFromFirst.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(lastBtn)

    //外部焦点试图介入时自动拉回弹窗内，同时 Escape 在 document 级始终被拦截
    document.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(panel!.contains(document.activeElement)).toBe(true)

    const escEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(escEvent)
    expect(escEvent.defaultPrevented).toBe(true)
    expect(wrapper.emitted('cancel')).toBeUndefined()

    //关闭弹窗后恢复背景属性与原先焦点
    await wrapper.setProps({ show: false })
    await nextTick()

    expect(appRoot.hasAttribute('inert')).toBe(false)
    expect(appRoot.getAttribute('aria-hidden')).toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(openerBtn)

    wrapper.unmount()
  })

  it('does not leave #app inert when unmounted before nextTick resolves', async () => {
    const appRoot = document.createElement('div')
    appRoot.id = 'app'
    document.body.appendChild(appRoot)

    document.documentElement.style.overflow = 'scroll'
    const wrapper = mount(ChallengeSheet, {
      attachTo: appRoot,
      props: {
        show: true,
        title: '请完成人机验证',
      },
    })

    //在 watcher 的 await nextTick() 完成前立即卸载
    wrapper.unmount()
    await nextTick()
    await nextTick()

    expect(appRoot.hasAttribute('inert')).toBe(false)
    expect(appRoot.getAttribute('aria-hidden')).toBeNull()
    expect(document.documentElement.style.overflow).toBe('scroll')
    expect(document.body.style.overflow).toBe('')
  })
})
