//本组件用于前端认证状态管理：负责本地注册、登录校验、会话持久化与登出
//提示：本文件作为页面和路由守卫的统一入口在二期保留，届时只需把底层的本地账号仓储、前端摘要和本地会话替换为后端接口与令牌方案

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { AccountRepositoryError, type AccountRepository } from '@/repositories/account-repository'
import { LocalAccountRepository } from '@/repositories/local-account-repository'
import type { AuthErrorCode, RegisterInput, Session } from '@/types/Account'
import {
  createPasswordSalt,
  digestPassword,
  isPasswordLengthValid,
  verifyPassword,
} from '@/utils/password'
import { clearSession, readSession, writeSession } from '@/utils/session'

//账号字段长度与邮箱格式校验常量（与账号仓储保持一致）
const MAX_EMAIL_LENGTH = 254
const MAX_DISPLAY_NAME_LENGTH = 50
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

//统一认证异常类，页面根据 code 决定提示文案或字段报错
export class AuthError extends Error {
  readonly code: AuthErrorCode

  constructor(code: AuthErrorCode, message: string) {
    super(message)
    this.name = 'AuthError'
    this.code = code
  }
}

//外部可注入的依赖配置，方便测试替换存储，也方便二期切换为后端仓储
export interface AuthStoreDependencies {
  repository?: AccountRepository
  storage?: Storage
}

//将用户输入的邮箱规范化：去除首尾空格并统一转小写
function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

//按实际字符数计数，避免 emoji 等多码元字符把长度算错
function charLength(value: string): number {
  return [...value].length
}

//校验邮箱非空、未超长且符合基本格式
function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && BASIC_EMAIL_PATTERN.test(email)
}

//将仓储层抛出的异常转换为统一的 AuthError，避免页面直接依赖仓储错误类型
function mapRepositoryError(error: unknown): AuthError {
  if (error instanceof AccountRepositoryError) {
    if (error.code === 'EMAIL_TAKEN') {
      return new AuthError('EMAIL_TAKEN', '该邮箱已注册')
    }
    if (error.code === 'STORAGE_UNAVAILABLE') {
      return new AuthError('STORAGE_UNAVAILABLE', error.message)
    }
    return new AuthError('INVALID_EMAIL', error.message)
  }

  return new AuthError('STORAGE_UNAVAILABLE', '本地存储不可用，无法保存账号信息')
}

//认证 Store 工厂：支持自定义 storeId 与依赖注入
export function createAuthStore(storeId = 'auth', deps: AuthStoreDependencies = {}) {
  return defineStore(storeId, () => {
    const repository = deps.repository ?? new LocalAccountRepository({ storage: deps.storage })

    //当前会话状态：初始化时直接从本地会话 JSON 恢复，一期演示不做启动时反查账号表
    const session = ref<Session | null>(readSession(deps.storage))
    //异步提交状态，用于控制登录/注册按钮 loading 防止重复点击
    const loading = ref(false)

    //派生状态，供路由守卫、侧边栏和 TodoStore 直接读取
    const isAuthenticated = computed(() => session.value !== null)
    const currentEmail = computed(() => session.value?.email ?? '')
    const displayName = computed(() => session.value?.displayName ?? '')

    //先落盘写入会话，再更新内存状态；存储失败直接报错，防止出现“界面显示已登录但刷新就掉”的假成功
    function persistSession(nextSession: Session): Session {
      const saved = writeSession(nextSession, deps.storage)
      if (!saved) {
        throw new AuthError(
          'STORAGE_UNAVAILABLE',
          '本地存储不可用，无法保存登录状态，请检查浏览器存储权限或可用空间',
        )
      }
      session.value = nextSession
      return nextSession
    }

    //手动从本地存储重新同步会话状态
    function restoreSession(): Session | null {
      session.value = readSession(deps.storage)
      return session.value
    }

    //本地注册：将用户输入规范化 -> 逐项校验 -> 生成盐和演示摘要 -> 写入账号表 -> 自动登录
    async function register(input: RegisterInput): Promise<Session> {
      const email = normalizeEmail(input.email)
      const normalizedDisplayName = input.displayName.trim()

      if (!isValidEmail(email)) {
        throw new AuthError('INVALID_EMAIL', '请输入合法的邮箱地址（不超过 254 个字符）')
      }

      if (
        charLength(normalizedDisplayName) < 1 ||
        charLength(normalizedDisplayName) > MAX_DISPLAY_NAME_LENGTH
      ) {
        throw new AuthError('INVALID_DISPLAY_NAME', '显示名长度须为 1–50 个字符')
      }

      //密码不做 trim，按 UTF-8 字节数校验 8–72 字节（与后端 bcrypt 上限保持一致）
      if (!isPasswordLengthValid(input.password)) {
        throw new AuthError('WEAK_PASSWORD', '密码长度须为 8–72 字节')
      }

      loading.value = true
      try {
        //生成随机盐和演示摘要，避免明文密码直接落入 localStorage（二期接后端后删除此步）
        const passwordSalt = createPasswordSalt()
        const passwordDigest = digestPassword(input.password, passwordSalt)

        const created = await repository
          .create({
            email,
            displayName: normalizedDisplayName,
            passwordSalt,
            passwordDigest,
            createdAt: Date.now(),
          })
          .catch((error: unknown) => {
            throw mapRepositoryError(error)
          })

        return persistSession({
          email: created.email,
          displayName: created.displayName,
        })
      } finally {
        loading.value = false
      }
    }

    //本地登录：规范化邮箱 -> 校验格式 -> 查本地账号并核对密码摘要 -> 写入会话
    async function login(email: string, password: string): Promise<Session> {
      const normalizedEmail = normalizeEmail(email)
      if (!isValidEmail(normalizedEmail)) {
        throw new AuthError('INVALID_EMAIL', '请输入合法的邮箱地址（不超过 254 个字符）')
      }

      if (!password) {
        throw new AuthError('INVALID_CREDENTIALS', '邮箱或密码错误')
      }

      loading.value = true
      try {
        const account = await repository.findByEmail(normalizedEmail)
        //账号不存在和密码不匹配统一返回同一文案，不对外泄露邮箱是否已注册
        if (
          !account ||
          !verifyPassword(password, account.passwordSalt, account.passwordDigest)
        ) {
          throw new AuthError('INVALID_CREDENTIALS', '邮箱或密码错误')
        }

        return persistSession({
          email: account.email,
          displayName: account.displayName,
        })
      } finally {
        loading.value = false
      }
    }

    //退出登录：只清除本地会话，保留已注册账号表和个人 Todo 数据
    function logout(): void {
      clearSession(deps.storage)
      session.value = null
    }

    return {
      session,
      loading,
      isAuthenticated,
      currentEmail,
      displayName,
      restoreSession,
      register,
      login,
      logout,
    }
  })
}

//导出默认认证 Store 实例，供路由守卫与各页面直接使用
export const useAuthStore = createAuthStore()
