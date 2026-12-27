//账号、会话与系统角色类型定义
//二期接入后端认证时按接口字段映射角色。

//定义系统级权限角色常量
export const SYSTEM_ROLES = ['admin', 'user'] as const

//推导系统级权限角色联合类型
export type SystemRole = (typeof SYSTEM_ROLES)[number]
//admin 对应 0 级系统管理员，user 对应普通用户

//定义系统角色中文标签映射
export const SYSTEM_ROLE_LABELS: Record<SystemRole, string> = {
  admin: '管理员',
  user: '普通用户',
}

//校验未知值是否为合法系统角色
export function isSystemRole(value: unknown): value is SystemRole {
  return value === 'admin' || value === 'user'
}

//定义一期内置系统管理员邮箱常量
export const PRESET_ADMIN_EMAIL = '575026356@qq.com'
//二期移除此硬编码常量，改由后端下发用户角色

//根据存储字段与预设管理员邮箱解析有效系统角色
export function resolveSystemRole(email: string, rawRole: unknown): SystemRole {
  if (isSystemRole(rawRole)) return rawRole
  return email === PRESET_ADMIN_EMAIL ? 'admin' : 'user'
}
//兼容一期旧版未写入 systemRole 的本地账号与会话记录

//定义用户当前登录会话状态
export interface Session {
  email: string
  displayName: string
  systemRole: SystemRole
}

//定义会话写入入参（角色可省略）
export interface SessionInput {
  email: string
  displayName: string
  systemRole?: SystemRole
}

//定义本地存储的完整账户信息
export interface LocalAccount {
  email: string
  displayName: string
  passwordSalt: string
  passwordDigest: string
  createdAt: number
  systemRole?: SystemRole
}
//passwordDigest 仅用于一期演示，二期接入后端后删除

//定义用户注册表单提交结构
export interface RegisterInput {
  email: string
  displayName: string
  password: string
}

//定义前端认证统一错误码
export type AuthErrorCode =
  | 'INVALID_EMAIL'
  | 'INVALID_DISPLAY_NAME'
  | 'WEAK_PASSWORD'
  | 'EMAIL_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'STORAGE_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE'
  | 'REQUEST_ABORTED'
