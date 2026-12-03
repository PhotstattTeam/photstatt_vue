//登录页人机验证防绕过回归测试：验证退出弹窗、切换邮箱、重新挂载均无法跳过人机验证

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { UiConfigProvider, UiMessageProvider } from 'photstatt-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createAppRouter } from '@/router'
import { captchaChallengeService, captchaGateService } from '@/services/captcha'
import { useAuthStore } from '@/stores/auth'
import LoginView from '../LoginView.vue'

const MOCK_MANIFEST_RESPONSE = {
  version: 1,
  categories: {
    stripes: { label: '斜纹条纹' },
    rings: { label: '同心圆环' },
    diamond: { label: '菱形图案' },
    cross: { label: '十字图案' },
  },
  items: [
    { key: 't1', src: 'tile-01.png', value: 'stripes' },
    { key: 't2', src: 'tile-02.png', value: 'stripes' },
    { key: 't3', src: 'tile-03.png', value: 'stripes' },
    { key: 't4', src: 'tile-04.png', value: 'stripes' },
    { key: 't5', src: 'tile-05.png', value: 'rings' },
    { key: 't6', src: 'tile-06.png', value: 'rings' },
    { key: 't7', src: 'tile-07.png', value: 'rings' },
    { key: 't8', src: 'tile-08.png', value: 'rings' },
    { key: 't9', src: 'tile-09.png', value: 'diamond' },
    { key: 't10', src: 'tile-10.png', value: 'diamond' },
    { key: 't11', src: 'tile-11.png', value: 'diamond' },
    { key: 't12', src: 'tile-12.png', value: 'diamond' },
    { key: 't13', src: 'tile-13.png', value: 'cross' },
    { key: 't14', src: 'tile-14.png', value: 'cross' },
    { key: 't15', src: 'tile-15.png', value: 'cross' },
    { key: 't16', src: 'tile-16.png', value: 'cross' },
  ],
}

async function mountLoginView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/login')
  await router.isReady()

  const Host = defineComponent({
    setup() {
      return () =>
        h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
          h(UiMessageProvider, null, () => h(LoginView)),
        )
    },
  })

  const wrapper = mount(Host, {
    attachTo: document.body,
    global: {
      plugins: [pinia, router],
    },
  })

  return { wrapper, router }
}

describe('LoginView captcha anti-bypass', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    captchaChallengeService.reset()
    captchaGateService.resetAll()
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => MOCK_MANIFEST_RESPONSE,
      } as Response),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('cannot bypass captcha by closing sheet, switching to demo account, or remounting login page', async () => {
    const { wrapper, router } = await mountLoginView()
    const emailInput = wrapper.find('input[type="email"]')
    const passwordInput = wrapper.find('input[type="password"]')
    const form = wrapper.find('form')

    //连续用错误密码提交 2 次
    await emailInput.setValue('wrong@example.com')
    await passwordInput.setValue('wrongpass1')
    await form.trigger('submit')
    await flushPromises()

    await passwordInput.setValue('wrongpass2')
    await form.trigger('submit')
    await flushPromises()

    //第 3 次提交触发底部人机验证弹窗
    await form.trigger('submit')
    await flushPromises()
    expect(document.body.querySelector('.challenge-sheet')).not.toBeNull()

    //点击“返回修改”退出弹窗，然后点“填入演示账号”换号并填正确密码尝试直接登录
    const cancelBtn = Array.from(document.body.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === '返回修改',
    )
    expect(cancelBtn).toBeDefined()
    cancelBtn!.click()
    await flushPromises()
    expect(document.body.querySelector('.challenge-sheet')).toBeNull()

    const fillDemoBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().trim() === '填入演示账号')
    await fillDemoBtn!.trigger('click')
    await flushPromises()

    await form.trigger('submit')
    await flushPromises()

    //即使换成了正确演示账号和密码，仍被拦截并重新弹出人机验证，不能直接登入
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.currentRoute.value.path).toBe('/login')
    expect(document.body.querySelector('.challenge-sheet')).not.toBeNull()

    wrapper.unmount()

    //模拟关闭页面/重开登录页后直接填正确演示账号登录，同样无法绕过
    const reopened = await mountLoginView()
    const fillDemoBtn2 = reopened.wrapper
      .findAll('button')
      .find((btn) => btn.text().trim() === '填入演示账号')
    await fillDemoBtn2!.trigger('click')
    await reopened.wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(document.body.querySelector('.challenge-sheet')).not.toBeNull()
    reopened.wrapper.unmount()
  })
})
