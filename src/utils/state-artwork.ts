//状态人物插画目录与七种页面状态映射
//二期新增独立 HTTP 错误页时，直接复用本映射。

//定义七种预置状态插画键名
export const STATE_ARTWORK_KEYS = [
  'not_found',
  'access_denied',
  'gone',
  'illegal_action',
  'internal_server_error',
  'request_timeout',
  'too_many_requests',
] as const

//推导状态插画联合键类型
export type StateArtworkKey = (typeof STATE_ARTWORK_KEYS)[number]

//定义人物柔光背景语义色调
export type StateArtworkTone = 'accent' | 'warning' | 'danger'

//定义单条状态插画元信息结构
export interface StateArtworkMeta {
  key: StateArtworkKey
  filename: string
  httpStatus?: number
  defaultTitle: string
  defaultDescription: string
  alt: string
  tone: StateArtworkTone
}

//定义解析地址后的完整状态插画数据
export interface ResolvedStateArtwork extends StateArtworkMeta {
  src: string
}

//登记全部七张状态人物图配置
export const STATE_ARTWORKS: Record<StateArtworkKey, StateArtworkMeta> = {
  not_found: {
    key: 'not_found',
    filename: 'NotFound-ren.png',
    httpStatus: 404,
    defaultTitle: '未找到对应内容',
    defaultDescription: '貌似并没有与之相匹配的项目呢',
    alt: '未找到对应内容状态插画',
    tone: 'accent',
  },
  access_denied: {
    key: 'access_denied',
    filename: 'Access-ren.png',
    httpStatus: 403,
    defaultTitle: '暂无访问权限',
    defaultDescription: '当前账号无权查看该页面或资源。',
    alt: '无访问权限状态插画',
    tone: 'warning',
  },
  gone: {
    key: 'gone',
    filename: 'gone-ren.png',
    httpStatus: 410,
    defaultTitle: '内容已失效',
    defaultDescription: '目标资源已被永久移除，无法继续访问。',
    alt: '内容已失效状态插画',
    tone: 'accent',
  },
  illegal_action: {
    key: 'illegal_action',
    filename: 'illegalAction-ren.png',
    httpStatus: 400,
    defaultTitle: '请求操作无效',
    defaultDescription: '当前提交的参数或操作不符合规则，请检查后重试。',
    alt: '非法操作状态插画',
    tone: 'warning',
  },
  internal_server_error: {
    key: 'internal_server_error',
    filename: 'InternalServerError-ren.png',
    httpStatus: 500,
    defaultTitle: '服务暂时开小差了',
    defaultDescription: '加载内容时发生异常，请稍后刷新重试。',
    alt: '服务异常状态插画',
    tone: 'danger',
  },
  request_timeout: {
    key: 'request_timeout',
    filename: 'RequestTimeout-ren.png',
    httpStatus: 408,
    defaultTitle: '请求等待超时',
    defaultDescription: '当前响应时间较长，请检查网络后重新尝试。',
    alt: '请求超时状态插画',
    tone: 'warning',
  },
  too_many_requests: {
    key: 'too_many_requests',
    filename: 'TooManyRequests-ren.png',
    httpStatus: 429,
    defaultTitle: '操作过于频繁',
    defaultDescription: '请求频率已达上限，请稍作休息后再试。',
    alt: '请求过于频繁状态插画',
    tone: 'warning',
  },
}
//全部七张均为透明底 PNG 立绘，统一配合 StateCharacterCard 破框模式展示

//规范化静态资源基础路径
function normalizeBaseUrl(raw?: string): string {
  const base = (raw ?? import.meta.env.BASE_URL ?? '/').trim()
  if (!base) return '/'
  return base.endsWith('/') ? base : `${base}/`
}

//拼装状态人物图静态访问地址
export function resolveStateArtworkUrl(key: StateArtworkKey, baseUrl?: string): string {
  const base = normalizeBaseUrl(baseUrl)
  const { filename } = STATE_ARTWORKS[key]
  return `${base}state/${encodeURIComponent(filename)}`
}

//获取包含解析路径的完整状态插画配置
export function getStateArtwork(key: StateArtworkKey, baseUrl?: string): ResolvedStateArtwork {
  return {
    ...STATE_ARTWORKS[key],
    src: resolveStateArtworkUrl(key, baseUrl),
  }
}
