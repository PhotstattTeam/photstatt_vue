//校验登录与注册完成后的站内跳转目标，防止开放重定向到外部链接或认证页回环
//LoginView、RegisterView 与路由守卫共用，二期保持相同安全契约。

import { isSafeRootRelativePath } from '@/utils/url'

//认证公开页与错误拦截页路径，登录或注册完成后不应再跳回这些页面形成循环
const AUTH_PATHS = new Set(['/login', '/register', '/403'])
const LOCAL_ORIGIN = 'http://local.invalid'

function isAuthPathname(pathname: string): boolean {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '') || '/'
  return AUTH_PATHS.has(normalized)
}

//解析并校验 query 中的 redirect 参数，不合法时统一回退到首页 '/'
export function resolveSafeRedirect(raw: unknown): string {
  const candidate = Array.isArray(raw) ? raw[0] : raw
  if (typeof candidate !== 'string') return '/'

  const trimmed = candidate.trim()
  //必须以单个 '/' 开头，拦截 'https://...'、'//evil.com'、'/\evil.com' 及控制字符
  if (!isSafeRootRelativePath(trimmed)) {
    return '/'
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed, LOCAL_ORIGIN)
  } catch {
    return '/'
  }

  if (parsed.origin !== LOCAL_ORIGIN) {
    return '/'
  }

  if (isAuthPathname(parsed.pathname)) {
    return '/'
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`
}
//提示：LoginView、RegisterView 和路由守卫共用这一个函数，避免各页面自己写正则漏掉 '//'、'/\' 或大小写认证页回环

//为登录/注册互相跳转链接传递经过安全校验的 redirect 查询参数
export function withRedirectQuery(
  path: string,
  rawRedirect: unknown,
): { path: string; query?: { redirect: string } } {
  const safe = resolveSafeRedirect(rawRedirect)
  return safe !== '/' ? { path, query: { redirect: safe } } : { path }
}
