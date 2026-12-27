//注册页表单提交、人机验证防重入与注册后自动登录单元测试

import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { UiConfigProvider, UiMessageProvider } from 'photstatt-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createAppRouter } from '@/router'
import { captchaChallengeService, captchaGateService } from '@/services/captcha'
import { useAuthStore } from '@/stores/auth'
import RegisterView from '../RegisterView.vue'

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

async function mountRegisterView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/register')
  await router.isReady()

  const Host = defineComponent({
    setup() {
      return () =>
        h(UiConfigProvider, { theme: 'light', locale: 'zh-CN' }, () =>
          h(UiMessageProvider, null, () => h(RegisterView)),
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

describe('RegisterView captcha and re-entry protection', () => {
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

  it('opens captcha once on rapid double submit and does not register without passing captcha', async () => {
    const createChallengeSpy = vi.spyOn(captchaChallengeService, 'createChallenge')
    const { wrapper, router } = await mountRegisterView()

    const textInputs = wrapper.findAll('input')
    await textInputs[0]!.setValue('Alice')
    await textInputs[1]!.setValue('alice-reg@example.com')
    await textInputs[2]!.setValue('password123')
    await textInputs[3]!.setValue('password123')

    const form = wrapper.find('form')
    void form.trigger('submit')
    void form.trigger('submit')
    await flushPromises()

    expect(createChallengeSpy).toHaveBeenCalledTimes(1)
    expect(document.body.querySelector('.challenge-sheet')).not.toBeNull()
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.currentRoute.value.path).toBe('/register')

    wrapper.unmount()
  })
})
