//个人 Todo 编辑抽屉状态回显与切换测试
//二期扩展表单字段时可在此同步补测

import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { PersonalPlan } from '@/types/TodoConstant'
import TodoEditorDrawer from '../TodoEditorDrawer.vue'

//构造一条用于编辑回显的示例计划
function createSamplePlan(status: PersonalPlan['status']): PersonalPlan {
  const startAt = Date.UTC(2026, 11, 2, 9, 0)
  return {
    id: 'plan-1',
    title: '完成状态下拉修复',
    note: '核验编辑态回显',
    startAt,
    endAt: startAt + 60 * 60_000,
    status,
    source: 'personal',
    createdAt: startAt,
    updatedAt: startAt,
  }
}

//验证新建默认选中、首次切换生效与编辑回显
describe('TodoEditorDrawer status select', () => {
  beforeAll(() => {
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal ??= function showModal() {
        this.setAttribute('open', '')
      }
      HTMLDialogElement.prototype.close ??= function close() {
        this.removeAttribute('open')
      }
    }
  })
  //jsdom 未实现原生 dialog.showModal，测试环境按最小行为补齐

  beforeEach(() => {
    window.localStorage.clear()
    setActivePinia(createPinia())
  })

  it('shows default status on create and updates immediately on first selection', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: null,
      },
    })
    await nextTick()

    const select = wrapper.find('select.ui-select')
    expect(select.exists()).toBe(true)
    expect((select.element as HTMLSelectElement).value).toBe('not_started')

    await select.setValue('in_progress')
    await nextTick()

    expect((select.element as HTMLSelectElement).value).toBe('in_progress')
    wrapper.unmount()
  })

  it('displays the plan status when opened in edit mode', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: createSamplePlan('completed'),
      },
    })
    await nextTick()

    const select = wrapper.find('select.ui-select')
    expect((select.element as HTMLSelectElement).value).toBe('completed')
    wrapper.unmount()
  })
})
