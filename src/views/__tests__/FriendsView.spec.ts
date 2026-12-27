//友情链接页卡片网格、空态与图标失败处理测试
//二期切换后端数据源仍保留本组展示断言。

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { UiConfigProvider, UiMessageProvider } from 'photstatt-ui'

import { createAppRouter } from '@/router'
import type { FriendLinkItem } from '@/types/Friends'
import { writeSession } from '@/utils/session'
import FriendsView from '../FriendsView.vue'

//构造挂载友情链接页的通用辅助函数
async function mountFriendsView(links?: readonly FriendLinkItem[]) {
  writeSession({ email: 'demo@photstatt.local', displayName: '演示用户', systemRole: 'user' })

  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/friends')
  await router.isReady()

  const Host = defineComponent({
    setup() {
      return () =>
        h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
          h(UiMessageProvider, null, () =>
            h(FriendsView, links !== undefined ? { links } : undefined),
          ),
        )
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

//验证友链默认空态、卡片网格与图标加载失败处理
describe('FriendsView.vue', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders site-styled header and configured friend links by default', async () => {
    const { wrapper } = await mountFriendsView()

    expect(wrapper.find('.app-page__eyebrow').text()).toBe('PHOTSTATT / FRIEND LINKS')
    expect(wrapper.find('.app-page__title').text()).toBe('友情链接')
    expect(wrapper.find('.app-page__back').attributes('href')).toBe('/')
    const demoCard = wrapper.find('a.friend-card--active[href="https://www.xauat.site/"]')
    expect(demoCard.exists()).toBe(true)
    expect(demoCard.find('.friend-card__name').text()).toBe('西安建筑科技大学iOS众创空间俱乐部')
    expect(demoCard.find('.friend-card__avatar').attributes('src')).toBe(
      'https://www.xauat.site/assets/iOS_Club_LOGO.png',
    )
    wrapper.unmount()
  })

  it('renders clean empty state when links list is empty', async () => {
    const { wrapper } = await mountFriendsView([])

    expect(wrapper.find('.friends-empty').exists()).toBe(true)
    expect(wrapper.findAll('.friend-card')).toHaveLength(0)
    wrapper.unmount()
  })

  it('renders centered vertical cards with avatar, title, description and safe external link', async () => {
    const { wrapper } = await mountFriendsView([
      {
        id: 'site-one',
        name: '示例友站',
        description: '这是一个示例友站的介绍说明。',
        href: 'https://example.com',
        avatar: '/friends/example.png',
      },
      {
        id: 'site-two',
        name: '无图友站',
        description: '没有配置图标时也保持居中排版。',
        href: 'https://example.org',
      },
    ])

    const cards = wrapper.findAll('.friend-card')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.attributes('href')).toBe('https://example.com')
    expect(cards[0]!.attributes('target')).toBe('_blank')
    expect(cards[0]!.attributes('rel')).toBe('noopener noreferrer')
    expect(cards[0]!.find('.friend-card__avatar').attributes('src')).toBe('/friends/example.png')
    expect(cards[0]!.find('.friend-card__name').text()).toBe('示例友站')
    expect(cards[0]!.find('.friend-card__desc').text()).toBe('这是一个示例友站的介绍说明。')
    expect(cards[1]!.find('.friend-card__avatar').exists()).toBe(false)
    wrapper.unmount()
  })

  it('hides broken avatar cleanly on image load error', async () => {
    const { wrapper } = await mountFriendsView([
      {
        id: 'broken-avatar',
        name: '测试站点',
        description: '验证图标加载失败处理',
        href: 'https://example.com',
        avatar: '/broken-logo.png',
      },
    ])

    const img = wrapper.find('.friend-card__avatar')
    expect(img.exists()).toBe(true)
    await img.trigger('error')

    expect(wrapper.find('.friend-card__avatar').exists()).toBe(false)
    wrapper.unmount()
  })
})
