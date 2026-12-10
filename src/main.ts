//应用入口：样式桥接、主题预同步与延迟挂载
//二期后端客户端初始化可放在挂载前完成

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { akTheme } from 'photstatt-ui'

import './main.css'
import 'photstatt-ui/style.css'
import './styles/theme-overrides.css'

import App from './App.vue'
import router from './router'
import { applyDocumentTheme, readThemeMode } from './utils/theme'

//将 ak-ui 主题变量桥接到根文档
for (const [name, value] of Object.entries(akTheme)) {
  document.documentElement.style.setProperty(name, value)
}
//必须在挂载前写入，避免首屏样式闪烁

//挂载前预同步已保存主题，防止深色闪白
applyDocumentTheme(readThemeMode())

//创建应用实例并注册状态与路由插件
const app = createApp(App)

app.use(createPinia())
app.use(router)

//等待初始路由解析完成后再挂载
void router.isReady().then(() => {
  app.mount('#app')
})
//防止首屏直达 /login 或 / 时被误判为页面切换而弹出过渡层
