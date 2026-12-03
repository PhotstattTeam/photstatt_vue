//本组件用于校验登录/注册完成后的站内跳转目标，防止开放重定向到外部链接

//认证公开页路径，登录或注册完成后不应再跳回这些页面形成循环
const AUTH_PATHS = ['/login', '/register']

function isAuthPath(path: string): boolean {
  return AUTH_PATHS.some(
    (authPath) =>
      path === authPath || path.startsWith(`${authPath}?`) || path.startsWith(`${authPath}#`),
  )
}

//解析并校验 query 中的 redirect 参数，不合法时统一回退到首页 '/'
export function resolveSafeRedirect(raw: unknown): string {
  const candidate = Array.isArray(raw) ? raw[0] : raw
  if (typeof candidate !== 'string') return '/'

  const trimmed = candidate.trim()
  //必须以单个 '/' 开头，拦截 'https://...' 与 '//evil.com' 等外站协议相对路径
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/'
  }

  if (isAuthPath(trimmed)) {
    return '/'
  }

  return trimmed
}
//提示：LoginView、RegisterView 和路由守卫共用这一个函数，避免各页面自己写正则漏掉 '//' 或认证页回环
