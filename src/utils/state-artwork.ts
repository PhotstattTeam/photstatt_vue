//状态人物插画目录与六种页面状态映射
//二期补充 410 或独立 403 素材时在此登记。

//定义已启用的六种状态插画键名
export const STATE_ARTWORK_KEYS = [
  'access',
  'not_found',
  'illegal_action',
  'internal_server_error',
  'request_timeout',
  'too_many_requests',
] as const
//gone-ren.png 暂未纳入映射表，后续换图后按需补登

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

//登记全部六张已启用状态人物图配置
export const STATE_ARTWORKS: Record<StateArtworkKey, StateArtworkMeta> = {
  access: {
    key: 'access',
    filename: 'Access-ren.png',
    httpStatus: 200,
    defaultTitle: '验证通过ヾ(≧▽≦*)o',
    defaultDescription: '操作已顺利完成，欢迎继续使用( •̀ ω •́ )✧',
    alt: '访问通过状态插画',
    tone: 'accent',
  },
  not_found: {
    key: 'not_found',
    filename: 'NotFound-ren.png',
    httpStatus: 404,
    defaultTitle: '未找到对应内容_(:з)∠)_',
    defaultDescription: '貌似并没有与之相匹配的项目呢=_=',
    alt: '未找到对应内容状态插画',
    tone: 'accent',
  },
  illegal_action: {
    key: 'illegal_action',
    filename: 'illegalAction-ren.png',
    httpStatus: 403,
    defaultTitle: '操作受限或无访问权限(ﾟДﾟ*)ﾉ',
    defaultDescription: '当前操作不符合规则或账号无权查看该资源(///￣皿￣)○～',
    alt: '操作受限或无访问权限状态插画',
    tone: 'warning',
  },
  internal_server_error: {
    key: 'internal_server_error',
    filename: 'InternalServerError-ren.png',
    httpStatus: 500,
    defaultTitle: '你找到服务器大人了吗喵？我们也在努力找呢喵~',
    defaultDescription: '加载内容时发生异常，请稍后刷新重试(。・ω・。)',
    alt: '服务异常状态插画',
    tone: 'danger',
  },
  request_timeout: {
    key: 'request_timeout',
    filename: 'RequestTimeout-ren.png',
    httpStatus: 408,
    defaultTitle: '看来你的网络被小恐龙占据了喵~刷新一下试试喵~',
    defaultDescription: '当前响应时间较长，请检查网络后重新尝试o((>ω< ))o',
    alt: '请求超时状态插画',
    tone: 'warning',
  },
  too_many_requests: {
    key: 'too_many_requests',
    filename: 'TooManyRequests-ren.png',
    httpStatus: 429,
    defaultTitle: '操作过于频繁o(≧口≦)o',
    defaultDescription: '按了太多次了了喵！~要坏掉了喵~',
    alt: '请求过于频繁状态插画',
    tone: 'warning',
  },
}
//全部为透明底 PNG 立绘，统一配合 StateCharacterCard 破框模式展示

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
