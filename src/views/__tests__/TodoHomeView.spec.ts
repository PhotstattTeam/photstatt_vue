//Todo 首页筛选、标签与图片预览测试
//二期新增分组筛选时同步补充用例。

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { UiConfigProvider, UiDialogProvider, UiMessageProvider } from 'photstatt-ui'
import { UiDatePicker } from 'photstatt-ui/date-picker'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LocalPlanGroupRepository } from '@/repositories/local-plan-group-repository'
import { LocalPlanRepository } from '@/repositories/local-plan-repository'
import PersonalGanttView from '@/components/todo/PersonalGanttView.vue'
import { useAuthStore } from '@/stores/auth'
import type { AssignedProjectPlan } from '@/types/TodoConstant'
import { readWorkspaceFilterState } from '@/utils/plan-filter'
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
          h(UiDialogProvider, null, () =>
            h(UiMessageProvider, null, () => h(TodoHomeView)),
          ),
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
    window.sessionStorage.clear()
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
    expect(sticker.attributes('src')).toBe('/state/NotFound-ren.webp')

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

    //点击缩略图打开 UiImagePreview 大图预览
    const thumbBtn = wrapper.find('.todo-item__thumb-btn')
    expect(thumbBtn.exists()).toBe(true)
    await thumbBtn.trigger('click')
    await flushPromises()

    const previewImg = wrapper.find('.ui-image-preview__img')
    expect(previewImg.exists()).toBe(true)
    expect(previewImg.attributes('src')).toBe('https://example.com/approval.png')

    wrapper.unmount()
  })

  it('confirms and removes a plan through useDialog without manual modal state', async () => {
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
      title: '待删除的临时计划',
      note: '',
      startAt: localTime(2026, 6, 15, 11, 0),
      endAt: localTime(2026, 6, 15, 12, 0),
      status: 'not_started',
    })

    const wrapper = await mountTodoHomeView()
    expect(wrapper.findAll('.todo-item')).toHaveLength(1)

    const deleteBtn = wrapper.findAll('button').find((btn) => btn.text().trim() === '删除')
    expect(deleteBtn).toBeDefined()
    await deleteBtn!.trigger('click')
    await flushPromises()

    const confirmBtn = Array.from(document.body.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === '确认删除',
    )
    expect(confirmBtn).toBeDefined()
    confirmBtn!.click()
    await flushPromises()

    expect(wrapper.findAll('.todo-item')).toHaveLength(0)
    wrapper.unmount()
  })

  it('automatically transitions a plan from deadline-soon to overdue as time passes', async () => {
    vi.useRealTimers()
    vi.useFakeTimers()
    vi.setSystemTime(localTime(2026, 6, 15, 11, 59))

    const repo = new LocalPlanRepository(email)
    await repo.create({
      title: '即将跨过截止时间',
      note: '测试定时刷新紧急度',
      startAt: localTime(2026, 6, 15, 10, 0),
      endAt: localTime(2026, 6, 15, 12, 0),
      status: 'in_progress',
    })

    const wrapper = await mountTodoHomeView()
    expect(wrapper.find('.todo-item--deadline').exists()).toBe(true)
    expect(wrapper.find('.todo-item--overdue').exists()).toBe(false)

    //推进 2 分钟越过 12:00 截止时间，无需手动刷新页面即转为已逾期
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    await flushPromises()

    expect(wrapper.find('.todo-item--overdue').exists()).toBe(true)
    expect(wrapper.find('.ui-card--overdue').exists()).toBe(true)
    expect(wrapper.text()).toContain('已逾期')

    wrapper.unmount()
  })

  it('displays admin visibility notice, plan group buckets, task progress, and switches between list/calendar/gantt views', async () => {
    const groupRepo = new LocalPlanGroupRepository(email)
    const dailyGroup = await groupRepo.create({ name: '日常计划' })

    const planRepo = new LocalPlanRepository(email)
    await planRepo.create({
      title: '编写周报',
      note: '同步本周进展',
      startAt: localTime(2026, 6, 15, 9, 0),
      endAt: localTime(2026, 6, 15, 11, 0),
      status: 'in_progress',
      groupId: dailyGroup.id,
      tasks: [
        { title: '整理数据', status: 'completed' },
        { title: '核对排期', status: 'todo' },
      ],
    })
    await planRepo.create({
      title: '临时沟通',
      note: '',
      startAt: localTime(2026, 6, 15, 10, 0),
      endAt: localTime(2026, 6, 15, 12, 0),
      status: 'not_started',
      groupId: null,
    })

    const wrapper = await mountTodoHomeView()

    //PRD 5.3 强制要求：明确提示系统管理员可查看个人计划
    expect(wrapper.text()).toContain('系统管理员可查看你的个人计划')
    expect(wrapper.find('.todo-group-bar').exists()).toBe(true)
    expect(wrapper.text()).toContain('日常计划')
    expect(wrapper.text()).toContain('未分组')
    expect(wrapper.text()).toContain('个人自建')
    expect(wrapper.text()).toContain('进度 50%')
    expect(wrapper.text()).toContain('任务 1/2')

    //切到工作日历视图
    const calendarRadio = wrapper
      .findAll('.todo-view-switcher [role="radio"]')
      .find((node) => node.text().trim() === '工作日历')
    expect(calendarRadio).toBeDefined()
    await calendarRadio!.trigger('click')
    await flushPromises()
    expect(wrapper.find('.personal-calendar').exists()).toBe(true)

    //切到个人甘特图视图并校验时段冲突提示
    const ganttRadio = wrapper
      .findAll('.todo-view-switcher [role="radio"]')
      .find((node) => node.text().trim() === '甘特图')
    expect(ganttRadio).toBeDefined()
    await ganttRadio!.trigger('click')
    await flushPromises()
    expect(wrapper.find('.personal-gantt').exists()).toBe(true)
    expect(wrapper.text()).toContain('检测到 2 条时段重叠计划')

    wrapper.unmount()
  })

  it('blocks dragging project plans in PersonalGanttView and emits project-drag-blocked', async () => {
    const projectPlan: AssignedProjectPlan = {
      id: 'proj-plan-1',
      title: '服务端接口联调',
      note: '由项目管理员排期',
      startAt: localTime(2026, 6, 15, 9, 0),
      endAt: localTime(2026, 6, 15, 13, 0),
      status: 'in_progress',
      tags: [],
      images: [],
      source: 'project',
      projectId: 'proj-1',
      projectName: 'ConsiliumOus',
      subProjectId: 'sub-be',
      subProjectName: '后端 1',
      projectArchived: false,
      progress: 30,
      progressManualOverride: false,
      tasks: [],
      createdAt: 1000,
      updatedAt: 1000,
    }

    const ganttWrapper = mount(PersonalGanttView, {
      props: {
        buckets: [
          {
            id: '__project__:proj-1:sub-be',
            kind: 'project',
            label: 'ConsiliumOus / 后端 1',
            subtitle: '项目计划组 · 只读聚合',
            readOnly: true,
            plans: [projectPlan],
          },
        ],
        collapsedGroupIds: new Set<string>(),
        now: localTime(2026, 6, 15, 10, 0),
      },
    })

    const bar = ganttWrapper.find('.gantt-bar')
    expect(bar.exists()).toBe(true)

    //单纯点击项目计划条应打开详情而不误弹“禁止拖动”警告
    await bar.trigger('pointerdown', { button: 0, clientX: 100 })
    window.dispatchEvent(new Event('pointerup'))
    await bar.trigger('click')
    expect(ganttWrapper.emitted('project-drag-blocked')).toBeUndefined()
    expect(ganttWrapper.emitted('select-plan')).toHaveLength(1)

    //横向拖动 >= 4px 时拦截并触发 project-drag-blocked，且抑制随后的 click 避免误弹抽屉
    await bar.trigger('pointerdown', { button: 0, clientX: 100 })
    const moveEvent = new Event('pointermove') as PointerEvent
    Object.defineProperty(moveEvent, 'clientX', { value: 112 })
    window.dispatchEvent(moveEvent)
    window.dispatchEvent(new Event('pointerup'))
    await bar.trigger('click')
    expect(ganttWrapper.emitted('project-drag-blocked')).toHaveLength(1)
    expect(ganttWrapper.emitted('select-plan')).toHaveLength(1)
    expect(ganttWrapper.emitted('reschedule-plan')).toBeUndefined()
    ganttWrapper.unmount()
  })

  it('persists filters across remount within session and clears them on logout', async () => {
    const groupRepo = new LocalPlanGroupRepository(email)
    const dailyGroup = await groupRepo.create({ name: '日常组' })
    const planRepo = new LocalPlanRepository(email)
    await planRepo.create({
      title: '完成文档校对',
      note: '检查链接',
      startAt: localTime(2026, 6, 15, 11, 0),
      endAt: localTime(2026, 6, 15, 12, 0),
      status: 'in_progress',
      groupId: dailyGroup.id,
      tags: [{ label: '重点', color: '#2563EB' }],
    })
    await planRepo.create({
      title: '归档旧邮件',
      note: '',
      startAt: localTime(2026, 6, 16, 10, 0),
      endAt: localTime(2026, 6, 16, 11, 0),
      status: 'completed',
      groupId: null,
    })

    const firstWrapper = await mountTodoHomeView()
    await firstWrapper.find('.todo-toolbar input[type="search"]').setValue('文档')
    const groupChip = firstWrapper
      .findAll('.todo-group-chip')
      .find((node) => node.text().includes('日常组'))
    expect(groupChip).toBeDefined()
    await groupChip!.trigger('click')
    const tagChip = firstWrapper
      .findAll('.todo-tag-bar .plan-tag')
      .find((node) => node.text().includes('重点'))
    expect(tagChip).toBeDefined()
    await tagChip!.trigger('click')
    await firstWrapper.find('select[aria-label="按来源筛选"]').setValue('personal')
    await firstWrapper.find('select[aria-label="按状态筛选"]').setValue('in_progress')
    await flushPromises()

    expect(firstWrapper.findAll('.todo-item')).toHaveLength(1)
    firstWrapper.unmount()

    //模拟切换页面返回或刷新后重新挂载，所有筛选条件应从 sessionStorage 恢复且不被首屏空数组误清
    const remountWrapper = await mountTodoHomeView()
    expect(
      (remountWrapper.find('.todo-toolbar input[type="search"]').element as HTMLInputElement).value,
    ).toBe('文档')
    expect(
      (remountWrapper.find('select[aria-label="按来源筛选"]').element as HTMLSelectElement).value,
    ).toBe('personal')
    expect(
      (remountWrapper.find('select[aria-label="按状态筛选"]').element as HTMLSelectElement).value,
    ).toBe('in_progress')
    expect(remountWrapper.findAll('.todo-item')).toHaveLength(1)
    expect(remountWrapper.find('.todo-item__title').text()).toBe('完成文档校对')

    //退出登录后清除当前会话筛选键
    const authStore = useAuthStore()
    authStore.logout()
    await flushPromises()
    expect(readWorkspaceFilterState(email)).toEqual({
      keyword: '',
      date: null,
      tag: null,
      groupId: null,
      source: 'all',
      status: 'all',
    })
    remountWrapper.unmount()
  })

  it('opens editor drawer on row click and isolates nested interactive controls', async () => {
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
      title: '整行点击测试计划',
      note: '测试事件隔离',
      startAt: localTime(2026, 6, 15, 11, 0),
      endAt: localTime(2026, 6, 15, 12, 0),
      status: 'not_started',
      tags: [{ label: '可筛选', color: '#2563EB' }],
      images: [{ src: 'https://example.com/row-click.png', name: 'row-click.png' }],
    })

    const wrapper = await mountTodoHomeView()
    const row = wrapper.find('.todo-item')
    expect(row.exists()).toBe(true)

    //点击行内标签只切换筛选，不误打开编辑抽屉
    await row.find('.todo-item__tags .plan-tag').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-drawer[open]').exists()).toBe(false)

    //点击缩略图只打开大图预览，不误打开编辑抽屉
    await row.find('.todo-item__thumb-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-drawer[open]').exists()).toBe(false)
    expect(wrapper.find('.ui-image-preview__img').exists()).toBe(true)

    //点击整行空白区域打开编辑抽屉
    await row.trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-drawer[open]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('collapses subtasks by default, expands inline on toggle, updates status and progress immediately, and supports overflow reveal', async () => {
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
      title: '含多项子任务的计划',
      note: '',
      startAt: localTime(2026, 6, 15, 11, 0),
      endAt: localTime(2026, 6, 15, 14, 0),
      status: 'in_progress',
      tasks: [
        { title: '子任务 1', status: 'completed' },
        { title: '子任务 2', status: 'todo' },
        { title: '子任务 3', status: 'todo' },
        { title: '子任务 4', status: 'todo' },
        { title: '子任务 5', status: 'todo' },
        { title: '子任务 6', status: 'todo' },
        { title: '子任务 7', status: 'todo' },
      ],
    })

    const wrapper = await mountTodoHomeView()
    const toggleBtn = wrapper.find('.todo-item__task-toggle')
    expect(toggleBtn.exists()).toBe(true)
    expect(toggleBtn.attributes('aria-expanded')).toBe('false')
    expect(toggleBtn.text()).toContain('任务 1/7')
    expect(wrapper.find('.inline-task-list').exists()).toBe(false)

    //点击任务计数展开子任务，不误开抽屉；默认仅展示前 5 条
    await toggleBtn.trigger('click')
    await flushPromises()
    expect(toggleBtn.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.ui-drawer[open]').exists()).toBe(false)
    expect(wrapper.findAll('.inline-task-row')).toHaveLength(5)
    const moreBtn = wrapper.find('.inline-task-list__more')
    expect(moreBtn.exists()).toBe(true)
    expect(moreBtn.text()).toContain('展开剩余 2 项')

    //点击展开剩余项后显示全部 7 条
    await moreBtn.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.inline-task-row')).toHaveLength(7)

    //勾选第 2 条子任务复选框：即时变为已完成并同步进度（2/7 = 29%），不弹成功 Toast
    const secondRow = wrapper.findAll('.inline-task-row')[1]!
    await secondRow.find('input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(wrapper.text()).toContain('任务 2/7')
    expect(wrapper.text()).toContain('进度 29%')
    expect(wrapper.find('.ui-message').exists()).toBe(false)
    expect(wrapper.find('.ui-drawer[open]').exists()).toBe(false)

    //点击第 3 条右侧三态按钮：todo -> in_progress -> completed
    const thirdStatusBtn = wrapper.findAll('.inline-task-row')[2]!.find('.inline-task-row__status')
    expect(thirdStatusBtn.text()).toContain('待办')
    await thirdStatusBtn.trigger('click')
    await flushPromises()
    expect(
      wrapper.findAll('.inline-task-row')[2]!.find('.inline-task-row__status').text(),
    ).toContain('进行中')
    await wrapper.findAll('.inline-task-row')[2]!.find('.inline-task-row__status').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('任务 3/7')

    //点击「在抽屉中管理」打开编辑抽屉
    await wrapper.find('.inline-task-list__manage').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-drawer[open]').exists()).toBe(true)
    wrapper.unmount()
  })
})
