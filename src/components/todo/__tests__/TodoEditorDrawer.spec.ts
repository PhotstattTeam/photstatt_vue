//个人 Todo 编辑抽屉交互与回显测试
//二期扩展表单字段时同步补充用例。

import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AssignedProjectPlan, PersonalPlan, PlanImage } from '@/types/TodoConstant'
import * as planUtils from '@/utils/plan'
import TodoEditorDrawer from '../TodoEditorDrawer.vue'

//构造一条用于编辑回显的示例计划
function createSamplePlan(
  status: PersonalPlan['status'],
  overrides: Partial<PersonalPlan> = {},
): PersonalPlan {
  const startAt = Date.UTC(2026, 11, 2, 9, 0)
  return {
    id: 'plan-1',
    title: '完成状态下拉修复',
    note: '核验编辑态回显',
    startAt,
    endAt: startAt + 60 * 60_000,
    status,
    tags: [],
    images: [],
    source: 'personal',
    createdAt: startAt,
    updatedAt: startAt,
    ...overrides,
  }
}

//验证状态选择、标签编辑与图片附件
describe('TodoEditorDrawer status select', () => {
  beforeAll(() => {
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal ??= function showModal() {
        this.setAttribute('open', '')
      }
      HTMLDialogElement.prototype.close ??= function close() {
        if (!this.hasAttribute('open')) return
        this.removeAttribute('open')
        this.dispatchEvent(new Event('close'))
      }
    }
  })
  //jsdom 未实现原生 dialog.showModal，测试环境按最小行为补齐

  beforeEach(() => {
    window.localStorage.clear()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.restoreAllMocks()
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

  it('supports preset tags, custom colored tags, color editing, and image URL attachments', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: null,
      },
    })
    await nextTick()

    //点选内置四象限快捷标签「紧急但不重要」
    const presetTag = wrapper
      .findAll('.tag-editor__quick-list .plan-tag')
      .find((node) => node.text().includes('紧急但不重要'))
    expect(presetTag).toBeDefined()
    await presetTag!.trigger('click')
    await nextTick()

    expect(wrapper.find('.tag-editor__selected').text()).toContain('紧急但不重要')

    //选择 UiColorPicker 原生色板中的紫色并输入新标签「设计评审」
    const purpleSwatch = wrapper
      .findAll('.ui-color-picker__swatch')
      .find((btn) => (btn.attributes('aria-label') ?? '').toUpperCase().includes('#7C3AED'))
    expect(purpleSwatch).toBeDefined()
    await purpleSwatch!.trigger('click')

    const tagInput = wrapper.find('input[aria-label="自定义标签名称"]')
    await tagInput.setValue('设计评审')
    const addTagBtn = wrapper.findAll('button').find((btn) => btn.text().trim() === '添加标签')
    expect(addTagBtn).toBeDefined()
    await addTagBtn!.trigger('click')
    await nextTick()

    const selectedTags = wrapper.findAll('.tag-editor__selected .plan-tag')
    expect(selectedTags).toHaveLength(2)
    expect(selectedTags[1]?.text()).toContain('设计评审')
    expect(selectedTags[1]?.attributes('style')).toContain('#7C3AED')

    //点击已选标签切换为调色态并修改颜色为绿色
    await selectedTags[1]!.trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('正在调整「设计评审」的颜色')

    const greenSwatch = wrapper
      .findAll('.ui-color-picker__swatch')
      .find((btn) => (btn.attributes('aria-label') ?? '').toUpperCase().includes('#16A34A'))
    expect(greenSwatch).toBeDefined()
    await greenSwatch!.trigger('click')
    await nextTick()
    expect(wrapper.findAll('.tag-editor__selected .plan-tag')[1]?.attributes('style')).toContain(
      '#16A34A',
    )

    //校验「内容描述」区内置添加图片图标按钮，并通过外链图标添加图片附件
    expect(wrapper.text()).toContain('内容描述')
    expect(wrapper.find('.desc-editor button[aria-label="添加图片"]').exists()).toBe(true)

    const urlToggleBtn = wrapper.find('.desc-editor button[aria-label="粘贴图片链接"]')
    expect(urlToggleBtn.exists()).toBe(true)
    await urlToggleBtn.trigger('click')
    await nextTick()

    const urlInput = wrapper.find('input[aria-label="图片外链地址"]')
    await urlInput.setValue('https://example.com/spec.png')
    const addUrlBtn = wrapper.findAll('button').find((btn) => btn.text().trim() === '添加')
    await addUrlBtn!.trigger('click')
    await nextTick()

    const thumbs = wrapper.findAll('.image-editor__thumb')
    expect(thumbs).toHaveLength(1)
    expect(thumbs[0]?.attributes('src')).toBe('https://example.com/spec.png')
    wrapper.unmount()
  })

  it('hydrates existing custom tags and images in edit mode', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: createSamplePlan('in_progress', {
          tags: [{ id: 'tag-edit-1', label: '紧急但不重要', color: '#D97706' }],
          images: [{ id: 'img-edit-1', src: 'https://example.com/a.png', name: 'a.png' }],
        }),
      },
    })
    await nextTick()

    expect(wrapper.find('.tag-editor__selected').text()).toContain('紧急但不重要')
    expect(wrapper.findAll('.image-editor__thumb')).toHaveLength(1)
    wrapper.unmount()
  })

  it('discards stale async image compression results after closing or switching plans', async () => {
    let resolveImage!: (image: PlanImage) => void
    const pendingImage = new Promise<PlanImage>((resolve) => {
      resolveImage = resolve
    })
    vi.spyOn(planUtils, 'processPlanImageFile').mockReturnValue(pendingImage)

    const planA = createSamplePlan('not_started', { id: 'plan-a', title: '计划 A' })
    const planB = createSamplePlan('in_progress', { id: 'plan-b', title: '计划 B' })

    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: planA,
      },
    })
    await nextTick()

    const fileInput = wrapper.find('input[type="file"]')
    const fakeFile = new File(['abc'], 'slow.png', { type: 'image/png' })
    Object.defineProperty(fileInput.element, 'files', {
      value: [fakeFile],
      configurable: true,
    })
    await fileInput.trigger('change')

    //压缩尚未结束前关闭抽屉并打开另一条计划 B
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, plan: planB })
    await nextTick()

    //此时计划 A 的慢压缩完成，不应串台写入计划 B 的图片列表
    resolveImage({ id: 'img-stale', src: 'data:image/png;base64,AAAA', name: 'slow.png' })
    await flushPromises()

    expect(wrapper.findAll('.image-editor__thumb')).toHaveLength(0)
    wrapper.unmount()
  })

  it('keeps drawer open when triggering local file picker or zero-coord clicks, while mask click still closes', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: null,
      },
    })
    await nextTick()

    const dialogEl = wrapper.find('dialog.ui-drawer').element as HTMLDialogElement
    vi.spyOn(dialogEl, 'getBoundingClientRect').mockReturnValue({
      left: 720,
      top: 0,
      right: 1280,
      bottom: 900,
      width: 560,
      height: 900,
      x: 720,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)

    //点击「添加图片」按钮会程序调用隐藏 input[type="file"].click()（clientX/Y 为 0）
    const addImageBtn = wrapper.find('.desc-editor button[aria-label="添加图片"]')
    await addImageBtn.trigger('click', { clientX: 820, clientY: 500 })
    await nextTick()

    expect(wrapper.emitted('update:show')).toBeUndefined()
    expect(dialogEl.hasAttribute('open')).toBe(true)

    //文件选择框取消时派发可冒泡 cancel 事件，不应冒泡到外层 dialog
    const dialogCancelSpy = vi.fn<() => void>()
    dialogEl.addEventListener('cancel', dialogCancelSpy)
    const fileInputEl = wrapper.find('input[type="file"]').element as HTMLInputElement
    fileInputEl.dispatchEvent(new Event('cancel', { bubbles: true }))
    expect(dialogCancelSpy).not.toHaveBeenCalled()

    //抽屉内部用键盘或 label 触发的 (0, 0) 合成点击不应误关抽屉
    const colorTrigger = wrapper.find('.ui-color-picker__trigger')
    await colorTrigger.trigger('click', { clientX: 0, clientY: 0 })
    const submitBtn = wrapper.findAll('.editor-footer button').find((btn) => btn.text().trim() === '创建计划')
    expect(submitBtn).toBeDefined()
    await submitBtn!.trigger('click', { clientX: 0, clientY: 0 })
    await nextTick()

    expect(wrapper.emitted('update:show')).toBeUndefined()
    expect(dialogEl.hasAttribute('open')).toBe(true)

    //直接点击抽屉左侧遮罩（坐标在 dialog 矩形之外）仍应正常关闭抽屉
    dialogEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 120, clientY: 300 }))
    await nextTick()

    expect(wrapper.emitted('update:show')?.[0]).toEqual([false])
    expect(dialogEl.hasAttribute('open')).toBe(false)
    wrapper.unmount()
  })

  it('opens nested UiImagePreview inside drawer and closes it via backdrop/cancel without closing outer drawer', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: createSamplePlan('in_progress', {
          images: [{ id: 'img-nest-1', src: 'https://example.com/nest.png', name: 'nest.png' }],
        }),
      },
    })
    await nextTick()

    const outerDialog = wrapper.find('dialog.ui-drawer').element as HTMLDialogElement
    const previewTrigger = wrapper.find('button[aria-label="预览图片：nest.png"]')
    expect(previewTrigger.exists()).toBe(true)

    await previewTrigger.trigger('click')
    await nextTick()

    const previewDialogWrapper = wrapper.find('dialog.ui-image-preview')
    expect(previewDialogWrapper.exists()).toBe(true)
    const previewDialog = previewDialogWrapper.element as HTMLDialogElement
    expect(previewDialog.hasAttribute('open')).toBe(true)

    //模拟按 ESC 触发内层 preview dialog 的 cancel 事件，外层抽屉应保持打开
    previewDialog.dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }))
    await nextTick()

    expect(wrapper.emitted('update:show')).toBeUndefined()
    expect(outerDialog.hasAttribute('open')).toBe(true)

    //再次打开并点击内层预览遮罩区域关闭，外层抽屉仍应保持打开
    await previewTrigger.trigger('click')
    await nextTick()
    const previewStage = wrapper.find('.ui-image-preview__stage')
    expect(previewStage.exists()).toBe(true)
    await previewStage.trigger('click')
    await nextTick()

    expect(wrapper.emitted('update:show')).toBeUndefined()
    expect(outerDialog.hasAttribute('open')).toBe(true)

    wrapper.unmount()
  })

  it('keeps note validation errors and unique input ids when toggling external image URL input', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: createSamplePlan('not_started', {
          note: 'a'.repeat(2005),
        }),
      },
    })
    await nextTick()

    //触发 note 字段超长校验报错
    const textarea = wrapper.find('textarea')
    await textarea.trigger('blur')
    await flushPromises()
    expect(wrapper.text()).toContain('内容描述不能超过 2000 个字符')

    //展开外链输入框后，描述框与外链输入框不得共用同一 DOM id
    const urlToggleBtn = wrapper.find('.desc-editor button[aria-label="粘贴图片链接"]')
    await urlToggleBtn.trigger('click')
    await nextTick()

    const urlInput = wrapper.find('input[aria-label="图片外链地址"]')
    expect(urlInput.exists()).toBe(true)
    const noteId = textarea.attributes('id')
    const urlId = urlInput.attributes('id')
    expect(noteId).toBeTruthy()
    expect(urlId).not.toBe(noteId)

    //添加外链并自动收起外链输入框后，note 超长报错必须保留
    await urlInput.setValue('https://example.com/keep-err.png')
    const addUrlBtn = wrapper.findAll('button').find((btn) => btn.text().trim() === '添加')
    await addUrlBtn!.trigger('click')
    await nextTick()

    expect(wrapper.find('input[aria-label="图片外链地址"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('内容描述不能超过 2000 个字符')
    wrapper.unmount()
  })

  it('prevents browser navigation on file dragover at image limit while ignoring non-file drags', async () => {
    const fourImages: PlanImage[] = [1, 2, 3, 4].map((n) => ({
      id: `img-${n}`,
      src: `https://example.com/${n}.png`,
      name: `${n}.png`,
    }))
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: createSamplePlan('in_progress', { images: fourImages }),
      },
    })
    await nextTick()

    const dropZone = wrapper.find('.desc-editor').element

    //文件拖拽到达上限时也必须 preventDefault 防止浏览器跳页
    const fileDragEvent = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(fileDragEvent, 'dataTransfer', {
      value: { types: ['Files'], files: [], dropEffect: '' },
    })
    dropZone.dispatchEvent(fileDragEvent)
    expect(fileDragEvent.defaultPrevented).toBe(true)

    //非文件文本拖拽不应被误拦截
    const textDragEvent = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(textDragEvent, 'dataTransfer', {
      value: { types: ['text/plain'], files: [], dropEffect: '' },
    })
    dropZone.dispatchEvent(textDragEvent)
    expect(textDragEvent.defaultPrevented).toBe(false)

    wrapper.unmount()
  })

  it('displays project ownership metadata, source issue link, and direct-create label for project plans', async () => {
    const baseProjectPlan: AssignedProjectPlan = {
      id: 'proj-plan-1',
      title: '完成权限接口联调',
      note: '按 PRD 表 C 联调',
      startAt: Date.UTC(2026, 11, 2, 9, 0),
      endAt: Date.UTC(2026, 11, 2, 11, 0),
      status: 'in_progress',
      tags: [],
      images: [],
      source: 'project',
      projectId: 'proj-1',
      projectName: 'ConsiliumOus',
      subProjectId: 'sub-be',
      subProjectName: '后端 1',
      issueId: 'ISS-42',
      issueTitle: '补充接口越权拦截',
      assigneeEmail: 'lead@photstatt.local',
      assigneeName: '李雷',
      progress: 40,
      progressManualOverride: false,
      tasks: [],
      createdAt: 1000,
      updatedAt: 1000,
    }

    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: baseProjectPlan,
        currentUserEmail: 'lead@photstatt.local',
      },
    })
    await nextTick()

    const meta = wrapper.find('.project-plan-meta')
    expect(meta.exists()).toBe(true)
    expect(meta.text()).toContain('ConsiliumOus')
    expect(meta.text()).toContain('后端 1')
    expect(meta.text()).toContain('李雷 (lead@photstatt.local)')
    expect(meta.text()).toContain('补充接口越权拦截 (#ISS-42)')

    await meta.find('.project-issue-link').trigger('click')
    expect(wrapper.emitted('open-issue')?.[0]).toEqual([
      { issueId: 'ISS-42', projectId: 'proj-1', subProjectId: 'sub-be' },
    ])

    await wrapper.setProps({
      plan: {
        ...baseProjectPlan,
        issueId: null,
        issueTitle: null,
      },
    })
    await nextTick()
    expect(wrapper.find('.project-plan-meta').text()).toContain('直接创建（未关联 Issue）')
    wrapper.unmount()
  })

  it('enforces task-level permissions between project plan assignee and ordinary member', async () => {
    const projectPlan: AssignedProjectPlan = {
      id: 'proj-plan-perm',
      title: '前端甘特图排期',
      note: '多成员协作',
      startAt: Date.UTC(2026, 11, 2, 9, 0),
      endAt: Date.UTC(2026, 11, 2, 12, 0),
      status: 'in_progress',
      tags: [],
      images: [],
      source: 'project',
      projectId: 'proj-1',
      projectName: 'ConsiliumOus',
      subProjectId: 'sub-fe',
      subProjectName: '前端 1',
      assigneeEmail: 'lead@photstatt.local',
      assigneeName: '负责人',
      progress: 0,
      progressManualOverride: false,
      tasks: [
        {
          id: 't-own',
          title: '调整刻度吸附',
          status: 'todo',
          order: 0,
          dueAt: null,
          assigneeEmail: 'member@photstatt.local',
        },
        {
          id: 't-other',
          title: '联调甘特图数据',
          status: 'in_progress',
          order: 1,
          dueAt: null,
          assigneeEmail: 'other@photstatt.local',
        },
      ],
      createdAt: 1000,
      updatedAt: 1000,
    }

    //1. 计划负责人：可改状态、可管理任务结构并选择任务负责人
    const leadWrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: projectPlan,
        currentUserEmail: 'lead@photstatt.local',
        memberOptions: [
          { email: 'member@photstatt.local', displayName: '成员甲' },
          { email: 'other@photstatt.local', displayName: '成员乙' },
        ],
      },
    })
    await nextTick()

    expect((leadWrapper.find('select.ui-select').element as HTMLSelectElement).disabled).toBe(false)
    expect(leadWrapper.find('input[aria-label="新增计划任务标题"]').exists()).toBe(true)
    const assigneeSelect = leadWrapper.find('select[aria-label="任务负责人：调整刻度吸附"]')
    expect(assigneeSelect.exists()).toBe(true)
    expect((assigneeSelect.element as HTMLSelectElement).value).toBe('member@photstatt.local')
    await assigneeSelect.setValue('other@photstatt.local')
    const leadSubmitBtn = leadWrapper
      .findAll('.editor-footer button')
      .find((btn) => btn.text().trim() === '更新状态与进度')
    expect(leadSubmitBtn).toBeDefined()
    leadWrapper.unmount()

    //2. 普通成员（有自己负责的任务）：状态禁用、任务结构只读、仅本人任务可改状态
    const memberWrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: projectPlan,
        currentUserEmail: 'member@photstatt.local',
        memberOptions: [
          { email: 'member@photstatt.local', displayName: '成员甲' },
          { email: 'other@photstatt.local', displayName: '成员乙' },
        ],
      },
    })
    await nextTick()

    expect((memberWrapper.find('select.ui-select').element as HTMLSelectElement).disabled).toBe(true)
    expect(memberWrapper.find('input[aria-label="新增计划任务标题"]').exists()).toBe(false)
    const ownTaskStatus = memberWrapper.find('select[aria-label="任务状态：调整刻度吸附"]')
    const otherTaskStatus = memberWrapper.find('select[aria-label="任务状态：联调甘特图数据"]')
    expect((ownTaskStatus.element as HTMLSelectElement).disabled).toBe(false)
    expect((otherTaskStatus.element as HTMLSelectElement).disabled).toBe(true)
    expect(memberWrapper.text()).toContain('仅负责人可改')

    await ownTaskStatus.setValue('completed')
    const memberSubmitBtn = memberWrapper
      .findAll('.editor-footer button')
      .find((btn) => btn.text().trim() === '更新我的任务状态')
    expect(memberSubmitBtn).toBeDefined()
    expect((memberSubmitBtn!.element as HTMLButtonElement).disabled).toBe(false)
    await memberSubmitBtn!.trigger('click')
    expect(memberWrapper.emitted('update-project-plan')?.[0]?.[0]).toMatchObject({
      id: 'proj-plan-perm',
      status: 'in_progress',
      progress: 50,
      tasks: [
        expect.objectContaining({ id: 't-own', status: 'completed' }),
        expect.objectContaining({ id: 't-other', status: 'in_progress' }),
      ],
    })
    memberWrapper.unmount()

    //3. 普通成员（无本人负责的任务）：提交按钮禁用
    const viewerWrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: projectPlan,
        currentUserEmail: 'viewer@photstatt.local',
      },
    })
    await nextTick()
    const viewerSubmitBtn = viewerWrapper
      .findAll('.editor-footer button')
      .find((btn) => btn.text().trim() === '更新我的任务状态')
    expect(viewerSubmitBtn).toBeDefined()
    expect((viewerSubmitBtn!.element as HTMLButtonElement).disabled).toBe(true)
    viewerWrapper.unmount()
  })

  it('displays project plan images in readonly mode and blocks empty task title on lead submit', async () => {
    const projectPlan: AssignedProjectPlan = {
      id: 'proj-plan-readonly-img',
      title: '项目附图与校验回归',
      note: '检查只读附图',
      startAt: Date.UTC(2026, 11, 2, 9, 0),
      endAt: Date.UTC(2026, 11, 2, 12, 0),
      status: 'in_progress',
      tags: [],
      images: [{ id: 'proj-img-1', src: 'https://example.com/proj.png', name: 'proj.png' }],
      source: 'project',
      projectId: 'proj-1',
      projectName: 'ConsiliumOus',
      subProjectId: 'sub-fe',
      subProjectName: '前端 1',
      assigneeEmail: 'lead@photstatt.local',
      assigneeName: '负责人',
      progress: 0,
      progressManualOverride: false,
      tasks: [
        {
          id: 't-lead-1',
          title: '原始任务标题',
          status: 'todo',
          order: 0,
          dueAt: null,
          assigneeEmail: 'lead@photstatt.local',
        },
      ],
      createdAt: 1000,
      updatedAt: 1000,
    }

    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: projectPlan,
        currentUserEmail: 'lead@photstatt.local',
      },
    })
    await nextTick()

    expect(wrapper.find('.image-editor__thumb').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="添加图片"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="移除图片：proj.png"]').exists()).toBe(false)

    const taskTitleInput = wrapper.find('input[aria-label="任务标题 1"]')
    await taskTitleInput.setValue('   ')
    const submitBtn = wrapper
      .findAll('.editor-footer button')
      .find((btn) => btn.text().trim() === '更新状态与进度')
    await submitBtn!.trigger('click')
    await nextTick()

    expect(wrapper.emitted('update-project-plan')).toBeUndefined()
    expect(wrapper.text()).toContain('存在空的计划任务标题')
    wrapper.unmount()
  })

  it('syncs 0-task status completion to progress 100, allows clearing manual override without tasks, and avoids duplicate DOM ids', async () => {
    const wrapper = mount(TodoEditorDrawer, {
      props: {
        show: true,
        plan: createSamplePlan('not_started', { progress: 0, progressManualOverride: false }),
      },
    })
    await nextTick()

    //检查抽屉内无重复 DOM id
    const idCounts = new Map<string, number>()
    for (const el of wrapper.element.querySelectorAll('[id]')) {
      const id = el.getAttribute('id')
      if (!id) continue
      idCounts.set(id, (idCounts.get(id) ?? 0) + 1)
    }
    const duplicates = [...idCounts.entries()].filter(([, count]) => count > 1)
    expect(duplicates).toEqual([])

    //无任务时切到已完成应自动同步进度为 100%
    const statusSelect = wrapper.find('select.ui-select')
    await statusSelect.setValue('completed')
    await nextTick()
    const numInput = wrapper.find('.plan-progress-field input[type="number"]')
    expect((numInput.element as HTMLInputElement).value).toBe('100')

    //无任务时手动修改进度后仍应出现「恢复自动」按钮，点击后恢复到已完成对应的 100%
    await numInput.setValue('50')
    await numInput.trigger('input')
    await nextTick()
    expect(wrapper.text()).toContain('已手动覆盖')
    const restoreBtn = wrapper
      .findAll('.plan-progress-field button')
      .find((btn) => btn.text().trim() === '恢复自动')
    expect(restoreBtn).toBeDefined()
    await restoreBtn!.trigger('click')
    await nextTick()
    expect(wrapper.text()).not.toContain('已手动覆盖')
    expect((numInput.element as HTMLInputElement).value).toBe('100')

    wrapper.unmount()
  })
})
