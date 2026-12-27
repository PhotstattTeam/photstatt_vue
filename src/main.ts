//应用入口：样式桥接、主题预同步与延迟挂载
//二期后端客户端初始化可放在挂载前完成

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import './main.css'
import 'photstatt-ui/core.css'
import './styles/theme-overrides.css'

import App from './App.vue'
import router from './router'
import { applyDocumentTheme, readThemeMode } from './utils/theme'

//挂载前预同步已保存主题，防止深色闪白
applyDocumentTheme(readThemeMode())

//创建应用实例并注册状态与路由插件
const app = createApp(App)

app.use(createPinia())
app.use(router)

function renderStartupError(): void {
  const mountEl = document.getElementById('app')
  if (!mountEl) return

  const card = document.createElement('div')
  card.style.cssText =
    'padding:2rem;font-family:var(--ui-font-sans,sans-serif);color:var(--ui-color-text-on-light,#111);max-width:32rem;margin:4rem auto;border:1px solid var(--ui-color-line,#ccc);background:var(--ui-color-paper,#fff)'

  const title = document.createElement('h1')
  title.style.cssText = 'margin:0 0 0.5rem;font-size:1.25rem'
  title.textContent = '页面资源加载失败'

  const desc = document.createElement('p')
  desc.style.cssText = 'margin:0 0 1rem;color:var(--ui-color-muted,#666)'
  desc.textContent = '初始化路由时发生异常，请检查网络后刷新重试。'

  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = '刷新页面'
  button.style.cssText =
    'padding:0.5rem 1rem;cursor:pointer;border:1px solid var(--ui-color-line,#ccc);background:var(--ui-action-primary-bg,#171a1d);color:var(--ui-action-primary-text,#f8f8f5)'
  button.addEventListener('click', () => {
    window.location.reload()
  })

  card.append(title, desc, button)
  mountEl.replaceChildren(card)
}
//使用 DOM API 绑定刷新事件，避免内联 onclick 在严格 CSP 下被拦截

//仅捕获初始路由解析异常，防止首屏异步路由块失败时永久白屏且不误吞 app.mount 异常
router
  .isReady()
  .then(
    () => {
      app.mount('#app')
    },
    (error: unknown) => {
      console.error('[startup] router.isReady() failed:', error)
      renderStartupError()
    },
  )
//防止首屏直达 /login 或 / 时被误判为页面切换而弹出过渡层
