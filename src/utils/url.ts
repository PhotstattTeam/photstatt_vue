//前端 URL 协议白名单校验与站点基础路径规范化工具
//供文档资源解析、友链、导航与路由重定向模块共用

const SAFE_RASTER_DATA_IMAGE_PATTERN =
  /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i
const ROOT_RELATIVE_PATH_PATTERN = /^\/(?![\\/])/

//判断字符串是否包含 ASCII 控制字符（0x00–0x1F 或 0x7F）
export function hasAsciiControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

//规范化站点基础路径，确保以 '/' 结尾
export function normalizeBaseUrl(raw?: string): string {
  const base = (raw ?? import.meta.env.BASE_URL ?? '/').trim()
  if (!base) return '/'
  return base.endsWith('/') ? base : `${base}/`
}

//校验是否为合法且具备非空主机名的 http/https 外链
export function isSafeHttpUrl(raw?: string): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || hasAsciiControlChars(trimmed)) return false

  try {
    const parsed = new URL(trimmed)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0
  } catch {
    return false
  }
}

//校验是否为单斜杠开头的站内根路径（拦截 '//evil.com'、'/\evil.com' 与控制字符）
export function isSafeRootRelativePath(raw?: string): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || hasAsciiControlChars(trimmed)) return false
  return ROOT_RELATIVE_PATH_PATTERN.test(trimmed)
}

//校验是否为位图 Base64 Data URL（拒绝 data:image/svg+xml 与非图片类型）
export function isSafeRasterDataImageUrl(raw?: string): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || hasAsciiControlChars(trimmed)) return false
  return SAFE_RASTER_DATA_IMAGE_PATTERN.test(trimmed)
}

//为站内根相对路径拼接站点 BASE_URL（已带非根 base 前缀时不重复拼接）
export function resolveAppAssetPath(raw: string, baseUrl?: string): string {
  const trimmed = raw.trim()
  if (!isSafeRootRelativePath(trimmed)) return trimmed
  const base = normalizeBaseUrl(baseUrl)
  if (base !== '/' && trimmed.startsWith(base)) return trimmed
  return `${base}${trimmed.slice(1)}`
}
