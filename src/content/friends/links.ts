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
  {
    id: 'xauat-library',
    name: '西安建筑科技大学图书馆',
    description: '西安建筑科技大学图书馆是学校重要的学术资源中心，为师生提供丰富的图书资料和学习空间。',
    href: 'https://lib.xauat.edu.cn/scenemanage/web_library',
    avatar: 'https://lib.xauat.edu.cn/file/uploads/scenemanage/6f54adb35ab94fb195016d770e574ce8.png',
  },
  {
    id: 'xauat-jwc',
    name: '西安建筑科技大学教务处',
    description: '西安建筑科技大学教务处负责学校的教学管理工作，包括课程安排、考试管理和学籍管理等。下拉到底找到教务管理系统可查看个人教务信息',
    href: 'https://jwc.xauat.edu.cn/',
    avatar: 'https://jwc.xauat.edu.cn/images/jwc-logo.png',
  },
  {
    id: 'xauat-lab-safty-education',
    name: '西安建筑科技大学实验室安全教育',
    description: '西安建筑科技大学实验室安全教育是学校重要的安全教育内容，为师生提供实验室安全知识和技能培训。(请注意！！此网站并没有采用HTTPS协议，务必在信任的网络环境下访问)',
    href: 'http://xauat.jcedutec.com.cn:8821/user/login',
    avatar: 'http://xauat.jcedutec.com.cn:8821/img/font.e5c6b94d.png',
  }
]
//按上述对象结构继续追加即可展示更多友链卡片，支持外链图标或 public 根路径图标
