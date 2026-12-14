//Todo 首页筛选、标签与图片预览测试
//二期新增分组筛选时同步补充用例。

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { UiConfigProvider, UiMessageProvider } from 'photstatt-ui'
import { UiDatePicker } from 'photstatt-ui/date-picker'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LocalPlanRepository } from '@/repositories/local-plan-repository'
import { writeSession } from '@/utils/session'
import TodoHomeView from '../TodoHomeView.vue'

//构造本地时区时间戳辅助函数
function localTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime()
}

//挂载带全局 Provider 的 TodoHomeView
async function mountTodoHomeView() {
  const pinia = createPinia()
  setActivePinia(pinia)

  const Host = defineComponent({
    setup() {
      return () =>
        h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
          h(UiMessageProvider, null, () => h(TodoHomeView)),
        )
    },
  })

  const wrapper = mount(Host, {
    global: {
      plugins: [pinia],
    },
  })

  await flushPromises()
  return wrapper
}

//验证筛选、紧急度预警、标签与大图预览
describe('TodoHomeView search and date filter', () => {
  const email = 'search@photstatt.local'

  beforeEach(() => {
    window.localStorage.clear()
    writeSession({ email, displayName: '检索测试用户' })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(localTime(2026, 6, 15, 10, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('hides filter toolbar when account has no plans', async () => {
    const wrapper = await mountTodoHomeView()

    expect(wrapper.find('.todo-toolbar').exists()).toBe(false)
    expect(wrapper.text()).toContain('还没有个人计划')
    wrapper.unmount()
  })

  it('filters by keyword and effective date, shows no-match empty state and resets filters', async () => {
    const repo = new LocalPlanRepository(email)
    await repo.create({
      title: '跨天架构评审',
      note: '核对检索与统计口径',
      startAt: localTime(2026, 6, 14, 22, 0),
      endAt: localTime(2026, 6, 16, 10, 0),
      status: 'in_progress',
    })
    await repo.create({
      title: '完成登录页测试',
      note: '补充边界用例',
      startAt: localTime(2026, 6, 15, 14, 0),
      endAt: localTime(2026, 6, 15, 16, 0),
      status: 'not_started',
    })
    await repo.create({
      title: '月度复盘会议',
      note: '总结迭代节奏',
      startAt: localTime(2026, 6, 20, 9, 0),
      endAt: localTime(2026, 6, 20, 11, 0),
      status: 'completed',
    })

    const wrapper = await mountTodoHomeView()
    expect(wrapper.find('.todo-toolbar').exists()).toBe(true)
    expect(wrapper.findAll('.todo-item')).toHaveLength(3)

    //词条检索命中备注中的关键词
    const searchInput = wrapper.find('.todo-toolbar input[type="search"]')
    await searchInput.setValue('统计口径')
    expect(wrapper.findAll('.todo-item')).toHaveLength(1)
    expect(wrapper.find('.todo-item__title').text()).toBe('跨天架构评审')
    expect(wrapper.find('.todo-list-meta').text()).toContain('筛选结果 1 / 共 3 条')

    //清空词条后按日期筛选，验证跨天计划与当日计划同时命中
    await searchInput.setValue('')
    const datePicker = wrapper.findComponent(UiDatePicker)
    datePicker.vm.$emit('update:modelValue', localTime(2026, 6, 15, 0, 0))
    await flushPromises()

    const matchedTitles = wrapper.findAll('.todo-item__title').map((node) => node.text())
    expect(matchedTitles).toEqual(['跨天架构评审', '完成登录页测试'])

    //叠加不匹配词条进入无命中空态并一键清空恢复全量
    await searchInput.setValue('不存在的词条')
    expect(wrapper.findAll('.todo-item')).toHaveLength(0)
    expect(wrapper.text()).toContain('貌似并没有与之相匹配的项目呢')
    expect(wrapper.find('.ui-card--popout').exists()).toBe(true)
    const sticker = wrapper.find('.todo-search-empty .state-character__image')
    expect(sticker.exists()).toBe(true)
    expect(sticker.attributes('src')).toBe('/state/NotFound-ren.png')

    const resetBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().trim() === '清空筛选')
    expect(resetBtn).toBeDefined()
    await resetBtn!.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.todo-item')).toHaveLength(3)
    expect(wrapper.find('.todo-list-meta').text()).toContain('按开始时间升序')
    wrapper.unmount()
  })

  it('upgrades card stripe class and row tags for 24h deadline and overdue plans', async () => {
    const repo = new LocalPlanRepository(email)
    await repo.create({
      title: '即将截止任务',
      note: '24 小时内截止',
      startAt: localTime(2026, 6, 15, 11, 0),
      endAt: localTime(2026, 6, 15, 18, 0),
      status: 'in_progress',
    })

    const deadlineWrapper = await mountTodoHomeView()
    expect(deadlineWrapper.find('.ui-card--deadline').exists()).toBe(true)
    expect(deadlineWrapper.find('.todo-item--deadline').exists()).toBe(true)
    expect(deadlineWrapper.text()).toContain('24h 内截止')
    deadlineWrapper.unmount()

    await repo.create({
      title: '已逾期任务',
      note: '超过结束时间',
      startAt: localTime(2026, 6, 14, 9, 0),
      endAt: localTime(2026, 6, 15, 9, 0),
      status: 'not_started',
    })

    const overdueWrapper = await mountTodoHomeView()
    expect(overdueWrapper.find('.ui-card--overdue').exists()).toBe(true)
    expect(overdueWrapper.find('.todo-item--overdue').exists()).toBe(true)
    expect(overdueWrapper.text()).toContain('已逾期')
    overdueWrapper.unmount()
  })

  it('renders custom colored tags and thumbnails, filters by tag and opens image preview modal', async () => {
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal ??= function showModal() {
        this.setAttribute('open', '')
      }
      HTMLDialogElement.prototype.close ??= function close() {
        this.removeAttribute('open')
      }
    }

    const repo = new LocalPlanRepository(email)
    await repo.create({
      title: '处理临时审批',
      note: '附截图留档',
      startAt: localTime(2026, 6, 15, 11, 0),
      endAt: localTime(2026, 6, 15, 12, 0),
      status: 'not_started',
      tags: [{ label: '紧急但不重要', color: '#D97706' }],
      images: [{ src: 'https://example.com/approval.png', name: 'approval.png' }],
    })
    await repo.create({
      title: '整理季度路线图',
      note: '长期规划',
      startAt: localTime(2026, 6, 16, 10, 0),
      endAt: localTime(2026, 6, 16, 12, 0),
      status: 'in_progress',
      tags: [{ label: '重要不紧急', color: '#2563EB' }],
    })

    const wrapper = await mountTodoHomeView()

    //展示标签筛选条与计划内自定义颜色标签
    expect(wrapper.find('.todo-tag-bar').exists()).toBe(true)
    expect(wrapper.findAll('.todo-item')).toHaveLength(2)
    expect(wrapper.find('.todo-item__tags').text()).toContain('紧急但不重要')

    //点击标签筛选条中的「紧急但不重要」过滤列表
    const filterTag = wrapper
      .findAll('.todo-tag-bar .plan-tag')
      .find((node) => node.text().includes('紧急但不重要'))
    expect(filterTag).toBeDefined()
    await filterTag!.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.todo-item')).toHaveLength(1)
    expect(wrapper.find('.todo-item__title').text()).toBe('处理临时审批')

    //点击缩略图打开大图预览弹窗
    const thumbBtn = wrapper.find('.todo-item__thumb-btn')
    expect(thumbBtn.exists()).toBe(true)
    await thumbBtn.trigger('click')
    await flushPromises()

    const previewImg = wrapper.find('.preview-stage__img')
    expect(previewImg.exists()).toBe(true)
    expect(previewImg.attributes('src')).toBe('https://example.com/approval.png')

    wrapper.unmount()
  })
})
