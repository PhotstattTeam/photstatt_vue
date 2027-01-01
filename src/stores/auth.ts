//前端认证状态、会话持久化与系统角色管理
//二期替换底层仓储、摘要与本地会话为后端接口。

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { AccountRepositoryError, type AccountRepository } from '@/repositories/account-repository'
import { LocalAccountRepository } from '@/repositories/local-account-repository'
import {
  resolveSystemRole,
  type AuthErrorCode,
  type RegisterInput,
  type Session,
  type SystemRole,
} from '@/types/Account'
import {
  countCodePoints,
  isValidEmail,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_EMAIL_LENGTH,
  normalizeEmail,
} from '@/utils/account-rules'
import {
  createPasswordSalt,
  digestPassword,
  isPasswordLengthValid,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_BYTES,
  verifyPassword,
} from '@/utils/password'
import { clearSession, readSession, writeSession } from '@/utils/session'
import { clearWorkspaceFilterState } from '@/utils/plan-filter'

//定义统一认证异常类
export class AuthError extends Error {
  readonly code: AuthErrorCode

  constructor(code: AuthErrorCode, message: string) {
    super(message)
    this.name = 'AuthError'
    this.code = code
  }
}

//定义认证 Store 可注入依赖配置
export interface AuthStoreDependencies {
  repository?: AccountRepository
  storage?: Storage
}

//将仓储异常映射为统一认证异常
function mapRepositoryError(
  error: unknown,
  validationCode: AuthErrorCode = 'INVALID_EMAIL',
): AuthError {
  if (error instanceof AccountRepositoryError) {
    if (error.code === 'EMAIL_TAKEN') {
      return new AuthError('EMAIL_TAKEN', '该邮箱已注册')
    }
    if (error.code === 'STORAGE_UNAVAILABLE') {
      return new AuthError('STORAGE_UNAVAILABLE', error.message)
    }
    return new AuthError(validationCode, error.message)
  }

  const fallbackMessage =
    error instanceof Error && error.message.trim()
      ? error.message.trim()
      : '认证服务暂不可用，请稍后重试'
  return new AuthError('SERVICE_UNAVAILABLE', fallbackMessage)
}

//构建支持依赖注入的认证 Store 工厂
export function createAuthStore(storeId = 'auth', deps: AuthStoreDependencies = {}) {
  return defineStore(storeId, () => {
    const repository = deps.repository ?? new LocalAccountRepository({ storage: deps.storage })

    //初始化当前会话与加载状态
    const session = ref<Session | null>(readSession(deps.storage))
    const loading = ref(false)
    let authSeq = 0
    let activeLoadingSeq = 0

    //派生登录态、账号信息与语义化权限标识
    const isAuthenticated = computed(() => session.value !== null)
    const currentEmail = computed(() => session.value?.email ?? '')
    const displayName = computed(() => session.value?.displayName ?? '')
    const systemRole = computed<SystemRole>(() => session.value?.systemRole ?? 'user')
    const isAdmin = computed(() => isAuthenticated.value && systemRole.value === 'admin')
    //页面与路由统一使用 isAdmin 或 hasRole，避免硬编码后端未定数字角色

    //判断当前登录账号是否具备任一目标角色
    function hasRole(roles: readonly SystemRole[]): boolean {
      if (!isAuthenticated.value) return false
      return roles.includes(systemRole.value)
    }

    //落盘写入会话后再更新内存状态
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
    //存储失败直接抛错，避免界面显示已登录但刷新失效

    //从本地存储重新同步会话状态（登出或切号时同步清理上一账号会话筛选态）
    function restoreSession(): Session | null {
      authSeq += 1
      activeLoadingSeq = 0
      loading.value = false
      const prevEmail = session.value?.email ?? ''
      const nextSession = readSession(deps.storage)
      if (prevEmail && nextSession?.email !== prevEmail) {
        clearWorkspaceFilterState(prevEmail)
      }
      session.value = nextSession
      return session.value
    }

    //执行本地账号注册并自动登录
    async function register(input: RegisterInput): Promise<Session> {
      const email = normalizeEmail(input.email)
      const normalizedDisplayName = input.displayName.trim()

      if (!isValidEmail(email)) {
        throw new AuthError('INVALID_EMAIL', `请输入合法的邮箱地址（不超过 ${MAX_EMAIL_LENGTH} 个字符）`)
      }

      if (
        countCodePoints(normalizedDisplayName) < 1 ||
        countCodePoints(normalizedDisplayName) > MAX_DISPLAY_NAME_LENGTH
      ) {
        throw new AuthError(
          'INVALID_DISPLAY_NAME',
          `显示名长度须为 1–${MAX_DISPLAY_NAME_LENGTH} 个字符`,
        )
      }

      if (!isPasswordLengthValid(input.password)) {
        throw new AuthError(
          'WEAK_PASSWORD',
          `密码长度须为 ${PASSWORD_MIN_BYTES}–${PASSWORD_MAX_BYTES} 字节`,
        )
      }

      const seq = ++authSeq
      activeLoadingSeq = seq
      loading.value = true
      try {
        const passwordSalt = createPasswordSalt()
        const passwordDigest = digestPassword(input.password, passwordSalt)

        const created = await repository
          .create({
            email,
            displayName: normalizedDisplayName,
            passwordSalt,
            passwordDigest,
            createdAt: Date.now(),
            systemRole: 'user',
          })
          .catch((error: unknown) => {
            throw mapRepositoryError(error, 'INVALID_EMAIL')
          })

        if (seq !== authSeq) {
          throw new AuthError('REQUEST_ABORTED', '注册请求已取消')
        }

        return persistSession({
          email: created.email,
          displayName: created.displayName,
          systemRole: resolveSystemRole(created.email, created.systemRole),
        })
      } finally {
        if (activeLoadingSeq === seq) {
          activeLoadingSeq = 0
          loading.value = false
        }
      }
    }
    //公开注册账号固定赋予 user 角色，密码按 UTF-8 字节数校验 8–72 字节

    //执行本地账号登录核验并持久化会话
    async function login(email: string, password: string): Promise<Session> {
      const normalizedEmail = normalizeEmail(email)
      if (!isValidEmail(normalizedEmail)) {
        throw new AuthError('INVALID_EMAIL', `请输入合法的邮箱地址（不超过 ${MAX_EMAIL_LENGTH} 个字符）`)
      }

      if (!password) {
        throw new AuthError('INVALID_CREDENTIALS', '邮箱或密码错误')
      }

      const seq = ++authSeq
      activeLoadingSeq = seq
      loading.value = true
      try {
        const account = await repository
          .findByEmail(normalizedEmail)
          .catch((error: unknown) => {
            throw mapRepositoryError(error, 'INVALID_CREDENTIALS')
          })

        if (seq !== authSeq) {
          throw new AuthError('REQUEST_ABORTED', '登录请求已取消')
        }

        if (
          !account ||
          !verifyPassword(password, account.passwordSalt, account.passwordDigest)
        ) {
          throw new AuthError('INVALID_CREDENTIALS', '邮箱或密码错误')
        }

        return persistSession({
          email: account.email,
          displayName: account.displayName,
          systemRole: resolveSystemRole(account.email, account.systemRole),
        })
      } finally {
        if (activeLoadingSeq === seq) {
          activeLoadingSeq = 0
          loading.value = false
        }
      }
    }
    //账号不存在与密码错误返回同一文案，避免泄露邮箱注册状态

    //退出登录并保留本地账号表与计划数据，同时清除当前会话筛选状态
    function logout(): void {
      authSeq += 1
      activeLoadingSeq = 0
      loading.value = false
      const prevEmail = session.value?.email ?? ''
      if (prevEmail) {
        clearWorkspaceFilterState(prevEmail)
      }
      clearSession(deps.storage)
      session.value = null
    }

    return {
      session,
      loading,
      isAuthenticated,
      currentEmail,
      displayName,
      systemRole,
      isAdmin,
      hasRole,
      restoreSession,
      register,
      login,
      logout,
    }
  })
}

//导出默认认证 Store 实例
export const useAuthStore = createAuthStore()
