//友情链接站点集中配置数组
//二期可将静态数组替换为后端友链接口。

import type { FriendLinkItem } from '@/types/Friends'

//定义友情链接清单，按需在此增删站点
export const FRIEND_LINKS: readonly FriendLinkItem[] = [
  {
    id: 'xauat-ios-club',
    name: '西安建筑科技大学iOS众创空间俱乐部',
    description:
      '由Apple公司资金支持，受南山书院和西安建筑科技大学大学生创新创业实践中心指导的学术型学生团体，致力于iOS开发技术交流与创新实践。',
    href: 'https://www.xauat.site/',
    avatar: 'https://www.xauat.site/assets/iOS_Club_LOGO.png',
  },
]
//按上述对象结构继续追加即可展示更多友链卡片，支持外链图标或 public 根路径图标
