//扩展 Vue Router 的路由元信息类型
//二期新增页面权限点或菜单字段时在此扩展。

import 'vue-router'

import type { SystemRole } from '@/types/Account'

//定义壳层布局模式类型
export type RouteLayout = 'auth' | 'app' | 'docs'

//向 vue-router 补充 RouteMeta 字段
declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    roles?: readonly SystemRole[]
    layout?: RouteLayout
    title?: string
    transitionGroup?: string
    transitionTitle?: string
    transitionDescription?: string
  }
}
//集中声明后，守卫与 App.vue 读取 route.meta 无需类型断言
