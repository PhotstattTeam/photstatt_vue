//数据统计页加载、指标与标签展示测试
//二期切后端统计接口时同步更新用例。

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { UiConfigProvider } from 'photstatt-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  LocalPlanRepository,
  PLANS_STORAGE_KEY_PREFIX,
  PLANS_STORAGE_VERSION,
} from '@/repositories/local-plan-repository'
import { createAppRouter } from '@/router'
import { writeSession } from '@/utils/session'
import { formatPlanRange } from '@/utils/time'
import InsightsView from '../InsightsView.vue'

//构造本地时区时间戳
function localTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime()
}

//挂载带路由与主题的统计页
async function mountInsightsView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/insights')
  await router.isReady()

  const Host = defineComponent({
    setup() {
      return () => h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () => h(InsightsView))
    },
  })

  const wrapper = mount(Host, {
    global: {
      plugins: [pinia, router],
    },
  })

  await flushPromises()
  return { wrapper, router }
}

//验证空态跳转、统计汇总与标签展示
describe('InsightsView', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(localTime(2026, 6, 15, 14, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders empty states, account storage metadata and navigates back to / from empty action', async () => {
    writeSession({ email: 'alice@photstatt.local', displayName: '爱丽丝' })
    const { wrapper, router } = await mountInsightsView()

    expect(wrapper.text()).toContain('PHOTSTATT / PLAN INSIGHTS')
    expect(wrapper.text()).toContain('数据统计')
    expect(wrapper.text()).toContain('爱丽丝')
    expect(wrapper.text()).toContain(`${PLANS_STORAGE_KEY_PREFIX}alice@photstatt.local`)
    expect(wrapper.text()).toContain(`v${PLANS_STORAGE_VERSION}`)
    expect(wrapper.text()).toContain('当前无延期计划')
    expect(wrapper.text()).toContain('当前还没有个人计划，前往创建第一条日程吧。')
    expect(wrapper.text()).toContain('暂无个人日程记录')

    const statGroups = wrapper.findAll('.ui-statistic')
    expect(statGroups.length).toBeGreaterThanOrEqual(8)

    const createBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().trim() === '前往新建计划')
    expect(createBtn).toBeDefined()
    await createBtn!.trigger('click')

    await vi.waitFor(
      () => {
        expect(router.currentRoute.value.path).toBe('/')
      },
      { timeout: 4000 },
    )
    wrapper.unmount()
  })

  it('loads plans from current email repository on mount and displays metrics, status distribution and overdue badges', async () => {
    const email = 'bob@photstatt.local'
    writeSession({ email, displayName: '鲍勃' })

    const repo = new LocalPlanRepository(email)
    const overdueStart = localTime(2026, 6, 15, 9, 0)
    const overdueEnd = localTime(2026, 6, 15, 11, 0)
    const upcomingStart = localTime(2026, 6, 15, 16, 0)
    const upcomingEnd = localTime(2026, 6, 15, 17, 30)
    const doneStart = localTime(2026, 6, 14, 10, 0)
    const doneEnd = localTime(2026, 6, 14, 11, 0)

    await repo.create({
      title: '补齐接口验收文档',
      note: '确认错误码列表',
      startAt: overdueStart,
      endAt: overdueEnd,
      status: 'in_progress',
      tags: [{ label: '紧急但不重要', color: '#D97706' }],
      images: [{ src: 'https://example.com/doc-preview.png', name: 'doc-preview.png' }],
    })
    await repo.create({
      title: '评审统计页交互',
      note: '检查深浅主题切换',
      startAt: upcomingStart,
      endAt: upcomingEnd,
      status: 'not_started',
    })
    await repo.create({
      title: '提交周报',
      note: '',
      startAt: doneStart,
      endAt: doneEnd,
      status: 'completed',
    })

    const { wrapper } = await mountInsightsView()

    const findStatValue = (label: string) =>
      wrapper
        .findAll('.ui-statistic')
        .find((node) => node.attributes('aria-label') === label)
        ?.find('.ui-statistic__value')
        .text()

    expect(findStatValue('全部计划')).toBe('3')
    expect(findStatValue('待处理')).toBe('2')
    expect(findStatValue('已完成')).toBe('1')
    expect(findStatValue('完成率')).toBe('33%')
    expect(findStatValue('已延期')).toBe('1')
    expect(findStatValue('今日安排')).toBe('2')
    expect(findStatValue('未来 7 天')).toBe('2')
    expect(findStatValue('累计排期时长')).toBe('4.5小时')

    // 已延期提示同时具备醒目样式、状态标签与文字说明
    expect(wrapper.find('.insights__time-tile--overdue').exists()).toBe(true)
    expect(wrapper.text()).toContain('需尽快处理')
    expect(wrapper.text()).toContain('共 1 条超时未完成')

    // 待推进计划区展示未完成项、中文状态、已延期标签、自定义标签、附图数量与时间段
    expect(wrapper.text()).toContain('补齐接口验收文档')
    expect(wrapper.text()).toContain('评审统计页交互')
    expect(wrapper.text()).toContain('已延期')
    expect(wrapper.text()).toContain('紧急但不重要')
    expect(wrapper.text()).toContain('附图 1')
    expect(wrapper.text()).toContain(formatPlanRange(overdueStart, overdueEnd))
    expect(wrapper.text()).toContain(formatPlanRange(upcomingStart, upcomingEnd))

    // 近期日程时间轴包含全部 3 条记录
    expect(wrapper.findAll('.ui-timeline-item')).toHaveLength(3)

    wrapper.unmount()
  })

  it('updates overdue and today counts automatically across deadline and midnight', async () => {
    vi.useRealTimers()
    vi.useFakeTimers()
    vi.setSystemTime(localTime(2026, 6, 15, 23, 59))

    const email = 'midnight@photstatt.local'
    writeSession({ email, displayName: '跨日测试用户' })

    const repo = new LocalPlanRepository(email)
    await repo.create({
      title: '今日晚间任务',
      note: '',
      startAt: localTime(2026, 6, 15, 22, 0),
      endAt: localTime(2026, 6, 16, 0, 0),
      status: 'in_progress',
    })

    const { wrapper } = await mountInsightsView()

    const findStatValue = (label: string) =>
      wrapper
        .findAll('.ui-statistic')
        .find((node) => node.attributes('aria-label') === label)
        ?.find('.ui-statistic__value')
        .text()

    expect(findStatValue('已延期')).toBe('0')
    expect(findStatValue('今日安排')).toBe('1')

    //推进 2 分钟跨过午夜 00:00，原计划进入已延期且不再属于新一天「今日安排」
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    await flushPromises()

    expect(findStatValue('已延期')).toBe('1')
    expect(findStatValue('今日安排')).toBe('0')
    expect(wrapper.find('.insights__time-tile--overdue').exists()).toBe(true)

    wrapper.unmount()
  })
})
