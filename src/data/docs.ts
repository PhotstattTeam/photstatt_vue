//内置的面向用户的帮助文档分类与使用指南
//二期接后端文档库时，可替换为远端拉取数据。

import type { DocArticle, DocCategory } from '@/types/Docs'

//定义使用指南左侧目录分类清单
export const DOC_CATEGORIES: readonly DocCategory[] = [
  {
    id: 'getting_started',
    label: '快速上手',
    description: '帮助你完成账号登录，并快速创建和管理第一条个人计划。',
    order: 1,
  },
  {
    id: 'guides',
    label: '功能指南',
    description: '介绍计划检索、状态管理、数据统计与外观主题等常用操作。',
    order: 2,
  },
]

//定义内置的五篇纯用户向使用指南文章
export const DOC_ARTICLES: readonly DocArticle[] = [
  {
    slug: 'personal-plan-quickstart',
    title: '创建与管理你的个人计划',
    categoryId: 'getting_started',
    publishedAt: '2026-12-06',
    pinned: true,
    coverVariant: 'timeline',
    blocks: [
      {
        type: 'paragraph',
        text: '登录后进入「个人计划」主页，所有日程会默认按开始时间先后排列，方便你优先处理临近安排。',
      },
      {
        type: 'heading',
        text: '新建一条个人计划',
      },
      {
        type: 'list',
        items: [
          '点击页面右上角的「新建计划」按钮，打开右侧编辑抽屉。',
          '填写计划标题与可选备注，并选择开始时间与结束时间。',
          '时间选择支持按 5 分钟步进调整，确认结束时间晚于开始时间后点击保存即可。',
        ],
      },
      {
        type: 'heading',
        text: '编辑、勾选与删除计划',
      },
      {
        type: 'list',
        items: [
          '点击计划条目对应的编辑按钮，可随时修改标题、备注、起止时间或当前状态。',
          '直接勾选列表左侧复选框，可快速将计划标记为已完成或恢复为未开始。',
          '点击删除后会在弹窗中再次确认，确认后即可移除该条计划。',
        ],
      },
    ],
  },
  {
    slug: 'account-login-guide',
    title: '账号注册、登录与退出说明',
    categoryId: 'getting_started',
    publishedAt: '2026-12-05',
    coverVariant: 'grid',
    blocks: [
      {
        type: 'paragraph',
        text: '首次使用时，你可以点击登录页下方的注册入口创建个人账号，也可以使用已有邮箱直接登录。',
      },
      {
        type: 'heading',
        text: '如何注册与登录',
      },
      {
        type: 'list',
        items: [
          '在注册页依次填写常用邮箱、显示名与登录密码，提交后会自动进入主页。',
          '如果想先快速体验界面，可在登录页点击一键填入演示账号后直接登录。',
          '如果连续输错密码，页面会提示完成一次简单的图形确认，按提示选择对应图片即可继续登录。',
        ],
      },
      {
        type: 'heading',
        text: '如何切换账号或退出登录',
      },
      {
        type: 'paragraph',
        text: '点击主页面左下角或帮助文档右上角的当前账号名称，在弹出菜单中选择「退出登录」，即可返回登录页切换其他账号。',
      },
    ],
  },
  {
    slug: 'plan-search-guide',
    title: '按关键词与日期查找计划',
    categoryId: 'guides',
    publishedAt: '2026-12-04',
    coverVariant: 'filter',
    blocks: [
      {
        type: 'paragraph',
        text: '当计划条目较多时，你可以在「个人计划」列表上方的筛选栏中，同时结合关键词和日期快速定位目标事项，输入后列表会即时刷新。',
      },
      {
        type: 'heading',
        text: '关键词筛选技巧',
      },
      {
        type: 'list',
        items: [
          '关键词会同时查找计划标题和备注中的内容，英文字母不区分大小写。',
          '用空格隔开多个词条时，只会保留同时包含这些词条的计划，便于进一步缩小范围。',
        ],
      },
      {
        type: 'heading',
        text: '按日期查看当天安排',
      },
      {
        type: 'paragraph',
        text: '在日期选择框中选定某一天后，列表会显示这一天内需要进行的全部计划；即使某条计划跨越多天，只要时间覆盖到所选日期，也会一并展示。',
      },
      {
        type: 'callout',
        tone: 'info',
        title: '快速恢复全部列表',
        text: '筛选后如果没有匹配的计划，点击清空筛选按钮即可一键回到完整的个人计划列表。',
      },
    ],
  },
  {
    slug: 'plan-status-guide',
    title: '计划状态说明与切换方法',
    categoryId: 'guides',
    publishedAt: '2026-12-03',
    coverVariant: 'blueprint',
    blocks: [
      {
        type: 'paragraph',
        text: '每条个人计划支持四种常见状态，帮助你清晰区分尚未启动、正在推进、已完成与不再执行的安排。',
      },
      {
        type: 'heading',
        text: '四种状态的适用场景',
      },
      {
        type: 'list',
        items: [
          '未开始：已经排好时间，准备在稍后启动的计划。',
          '进行中：当前正在推进中的任务，便于在待办中优先关注。',
          '已完成：已经结束的事项，会计入整体完成进度。',
          '已取消：临时调整或不再执行的计划，保留记录但不计入待推进事项。',
        ],
      },
      {
        type: 'heading',
        text: '两种快捷切换方式',
      },
      {
        type: 'paragraph',
        text: '日常打卡时可以直接点选列表中的复选框快速完成；如果需要将计划设为「进行中」或「已取消」，点开该条计划的编辑抽屉选择对应状态并保存即可。',
      },
    ],
  },
  {
    slug: 'insights-and-theme-guide',
    title: '查看数据统计与切换外观主题',
    categoryId: 'guides',
    publishedAt: '2026-12-02',
    coverVariant: 'insights',
    blocks: [
      {
        type: 'paragraph',
        text: '点击主页面左侧导航中的「数据统计」，即可从完成进度、时间分布和近期日程三个角度总览你的计划执行情况。',
      },
      {
        type: 'heading',
        text: '统计页常用指标',
      },
      {
        type: 'list',
        items: [
          '顶部概览卡片：展示计划总数、待推进数量、已完成数量与整体完成率。',
          '时间分布提醒：汇总已超过结束时间仍未完成的延期提醒、今日安排、未来 7 天日程与累计排期时长。',
          '状态分布与日程时间轴：直观查看各状态占比、待推进清单以及近期日程先后顺序。',
        ],
      },
      {
        type: 'heading',
        text: '切换浅色与深色外观',
      },
      {
        type: 'paragraph',
        text: '在主页左侧栏底部、登录页右上角或帮助文档顶栏中，均提供「浅色」「深色」「跟随系统」三档主题按钮，点击即可立即切换并记住你的偏好。',
      },
    ],
  },
]
//所有正文仅面向终端用户说明操作方式，字数由工具函数自动计算
