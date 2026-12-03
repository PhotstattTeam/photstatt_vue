//本组件用于前端身份认证管理，包括注册

//用户当前登录会话状态
export interface Session {
  email: string
  displayName: string
}

//本地存储的完整账户信息
export interface LocalAccount {
  email: string          // 已 trim + lowercase
  displayName: string
  passwordSalt: string   // 16 字节随机盐，hex（不做这个老大会打死我妈？）
  passwordDigest: string // 此哈希仅用于mvp可行性验证，当后端完成对接后需要删除
  createdAt: number
}

//用户注册时提交表单的合法数据规定
export interface RegisterInput {
  email: string
  displayName: string
  password: string
}

//不合法数据报错
export type AuthErrorCode =
  | 'INVALID_EMAIL'//邮箱不合法
  | 'INVALID_DISPLAY_NAME'//非法ID
  | 'WEAK_PASSWORD'//弱密码 （暂且做一个吧，但感觉判定不严谨）
  | 'EMAIL_TAKEN'//邮箱占用
  | 'INVALID_CREDENTIALS'//登陆凭证错误（邮箱？？密码？？）
  | 'STORAGE_UNAVAILABLE'//本地存储不可用（隐私模式或配额满）