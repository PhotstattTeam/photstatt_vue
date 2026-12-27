//本文件用于测试 AuthStore：覆盖会话恢复、注册校验、登录核验、登出留存数据及存储异常处理

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  ACCOUNTS_STORAGE_KEY,
  ADMIN_ACCOUNT,
  DEMO_ACCOUNT,
  LocalAccountRepository,
} from '@/repositories/local-account-repository'
import type { LocalAccount } from '@/types/Account'
import { createPasswordSalt, digestPassword } from '@/utils/password'
import { SESSION_STORAGE_KEY } from '@/utils/session'
import { AuthError, createAuthStore, useAuthStore } from '../auth'

//模拟写入受限的 Storage（如隐私模式或存储配额已满）
function createBrokenWriteStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem() {
      throw new Error('QuotaExceededError')
    },
  }
}

describe('AuthStore', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setActivePinia(createPinia())
  })

  it('restores an existing valid session on initialization without querying accounts', () => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ email: '  Saved@Example.COM ', displayName: '  Saved User  ' }),
    )

    const auth = useAuthStore()

    expect(auth.isAuthenticated).toBe(true)
    expect(auth.session).toEqual({
      email: 'saved@example.com',
      displayName: 'Saved User',
      systemRole: 'user',
    })
    expect(auth.currentEmail).toBe('saved@example.com')
    expect(auth.displayName).toBe('Saved User')
    expect(auth.isAdmin).toBe(false)
  })

  it('starts unauthenticated when session JSON is missing or corrupted', () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, '{corrupted')

    const auth = useAuthStore()

    expect(auth.isAuthenticated).toBe(false)
    expect(auth.session).toBeNull()
  })

  it('registers a new account, stores digest instead of plaintext, and persists session', async () => {
    const auth = useAuthStore()

    const session = await auth.register({
      email: '  Alice@Example.COM ',
      displayName: '  Alice  ',
      password: 'correct-horse-battery',
    })

    expect(session).toEqual({
      email: 'alice@example.com',
      displayName: 'Alice',
      systemRole: 'user',
    })
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.loading).toBe(false)

    const rawAccounts = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY)
    expect(rawAccounts).not.toBeNull()
    expect(rawAccounts).not.toContain('correct-horse-battery')

    //模拟页面刷新后重建 Pinia，验证登录会话可正常恢复
    setActivePinia(createPinia())
    const restoredAuth = useAuthStore()
    expect(restoredAuth.isAuthenticated).toBe(true)
    expect(restoredAuth.session).toEqual(session)
  })

  it('rejects invalid registration inputs with specific AuthErrorCode', async () => {
    const auth = useAuthStore()

    await expect(
      auth.register({
        email: 'invalid-email',
        displayName: 'Alice',
        password: 'valid-password',
      }),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'INVALID_EMAIL',
    })

    await expect(
      auth.register({
        email: 'alice@example.com',
        displayName: '   ',
        password: 'valid-password',
      }),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'INVALID_DISPLAY_NAME',
    })

    await expect(
      auth.register({
        email: 'alice@example.com',
        displayName: 'a'.repeat(51),
        password: 'valid-password',
      }),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'INVALID_DISPLAY_NAME',
    })

    await expect(
      auth.register({
        email: 'alice@example.com',
        displayName: 'Alice',
        password: 'short7',
      }),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'WEAK_PASSWORD',
    })

    await expect(
      auth.register({
        email: 'alice@example.com',
        displayName: 'Alice',
        password: '密'.repeat(25), // 75 字节，超出 72 字节上限
      }),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'WEAK_PASSWORD',
    })
  })

  it('rejects duplicate normalized email on registration with EMAIL_TAKEN', async () => {
    const auth = useAuthStore()

    await auth.register({
      email: 'alice@example.com',
      displayName: 'Alice',
      password: 'valid-password',
    })

    await expect(
      auth.register({
        email: ' ALICE@Example.COM ',
        displayName: 'Alice Two',
        password: 'another-password',
      }),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'EMAIL_TAKEN',
    })

    await expect(
      auth.register({
        email: 'DEMO@photstatt.local',
        displayName: 'Demo Copy',
        password: 'another-password',
      }),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'EMAIL_TAKEN',
    })
  })

  it('logs in with the seeded demo account and registered accounts', async () => {
    const auth = useAuthStore()

    const demoSession = await auth.login('  DEMO@photstatt.local ', 'demo12345')
    expect(demoSession).toEqual({
      email: DEMO_ACCOUNT.email,
      displayName: DEMO_ACCOUNT.displayName,
      systemRole: 'user',
    })
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isAdmin).toBe(false)

    auth.logout()
    const adminTestSalt = createPasswordSalt()
    const useAdminTestAuth = createAuthStore('auth-admin-login-test', {
      repository: {
        list: async () => [],
        findByEmail: async (email) =>
          email === ADMIN_ACCOUNT.email
            ? {
                ...ADMIN_ACCOUNT,
                passwordSalt: adminTestSalt,
                passwordDigest: digestPassword('test-admin-pass', adminTestSalt),
              }
            : null,
        create: async (account) => account,
      },
    })
    const adminAuth = useAdminTestAuth()
    const adminSession = await adminAuth.login(ADMIN_ACCOUNT.email, 'test-admin-pass')
    expect(adminSession).toEqual({
      email: ADMIN_ACCOUNT.email,
      displayName: ADMIN_ACCOUNT.displayName,
      systemRole: 'admin',
    })
    expect(adminAuth.isAdmin).toBe(true)
    expect(adminAuth.hasRole(['admin'])).toBe(true)
    adminAuth.logout()

    auth.logout()
    await auth.register({
      email: 'bob@example.com',
      displayName: 'Bob',
      password: 'bob-secret-password',
    })
    auth.logout()

    const bobSession = await auth.login('bob@example.com', 'bob-secret-password')
    expect(bobSession).toEqual({
      email: 'bob@example.com',
      displayName: 'Bob',
      systemRole: 'user',
    })
  })

  it('rejects unknown email and wrong password uniformly with INVALID_CREDENTIALS', async () => {
    const auth = useAuthStore()

    await expect(auth.login('unknown@example.com', 'demo12345')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'INVALID_CREDENTIALS',
      message: '邮箱或密码错误',
    })

    await expect(auth.login('demo@photstatt.local', 'wrong-password')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'INVALID_CREDENTIALS',
      message: '邮箱或密码错误',
    })

    await expect(auth.login('not-an-email', 'demo12345')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'INVALID_EMAIL',
    })
  })

  it('clears session on logout while preserving accounts and plan storage', async () => {
    const auth = useAuthStore()

    await auth.register({
      email: 'alice@example.com',
      displayName: 'Alice',
      password: 'valid-password',
    })
    window.localStorage.setItem(
      'photstatt.phase1.plans.v1.alice@example.com',
      JSON.stringify({ version: 1, plans: [] }),
    )

    auth.logout()

    expect(auth.isAuthenticated).toBe(false)
    expect(auth.session).toBeNull()
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull()
    expect(window.localStorage.getItem(ACCOUNTS_STORAGE_KEY)).not.toBeNull()
    expect(
      window.localStorage.getItem('photstatt.phase1.plans.v1.alice@example.com'),
    ).not.toBeNull()
  })

  it('throws STORAGE_UNAVAILABLE when account or session persistence fails', async () => {
    const brokenStorage = createBrokenWriteStorage()

    const useBrokenAuth = createAuthStore('auth-broken-write', {
      storage: brokenStorage,
    })
    const brokenAuth = useBrokenAuth()

    await expect(
      brokenAuth.register({
        email: 'carol@example.com',
        displayName: 'Carol',
        password: 'valid-password',
      }),
    ).rejects.toBeInstanceOf(AuthError)

    await expect(
      brokenAuth.register({
        email: 'carol@example.com',
        displayName: 'Carol',
        password: 'valid-password',
      }),
    ).rejects.toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
    })

    //账号表可读取内置演示账号，但写入会话失败时不应将内存误标为已登录
    const useBrokenSessionOnly = createAuthStore('auth-broken-session', {
      repository: new LocalAccountRepository(),
      storage: brokenStorage,
    })
    const brokenSessionAuth = useBrokenSessionOnly()

    await expect(
      brokenSessionAuth.login('demo@photstatt.local', 'demo12345'),
    ).rejects.toMatchObject({
      name: 'AuthError',
      code: 'STORAGE_UNAVAILABLE',
    })
    expect(brokenSessionAuth.isAuthenticated).toBe(false)
    expect(brokenSessionAuth.session).toBeNull()
  })

  it('does not lock loading when validation fails concurrently and aborts stale async login on logout', async () => {
    let resolveFind!: (account: LocalAccount | null) => void
    const salt = createPasswordSalt()
    const validAccount: LocalAccount = {
      email: 'alice@example.com',
      displayName: 'Alice',
      passwordSalt: salt,
      passwordDigest: digestPassword('secret12345', salt),
      createdAt: 1000,
      systemRole: 'user',
    }

    const useAsyncAuth = createAuthStore('auth-async-seq-test', {
      repository: {
        list: async () => [],
        findByEmail: () =>
          new Promise<LocalAccount | null>((resolve) => {
            resolveFind = resolve
          }),
        create: async (account) => account,
      },
    })
    const auth = useAsyncAuth()

    //发起在途异步登录，随后并发触发参数校验失败，不得导致 loading 永久卡死
    const pendingLogin = auth.login('alice@example.com', 'secret12345')
    expect(auth.loading).toBe(true)

    await expect(auth.login('bad-email', 'secret12345')).rejects.toMatchObject({
      code: 'INVALID_EMAIL',
    })
    expect(auth.loading).toBe(true)

    resolveFind(validAccount)
    await pendingLogin
    expect(auth.loading).toBe(false)
    expect(auth.isAuthenticated).toBe(true)

    //再次发起异步登录并在返回前调用 logout，过期响应必须抛 REQUEST_ABORTED 且不写回会话
    auth.logout()
    const abortedLogin = auth.login('alice@example.com', 'secret12345')
    auth.logout()
    resolveFind(validAccount)

    await expect(abortedLogin).rejects.toMatchObject({
      name: 'AuthError',
      code: 'REQUEST_ABORTED',
    })
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.loading).toBe(false)

    //仓储抛出未知异常时映射为 AuthError(SERVICE_UNAVAILABLE)
    const useBrokenRepoAuth = createAuthStore('auth-broken-repo-login-test', {
      repository: {
        list: async () => [],
        findByEmail: async () => {
          throw new Error('后端网关超时')
        },
        create: async (account) => account,
      },
    })
    await expect(useBrokenRepoAuth().login('alice@example.com', 'secret12345')).rejects.toMatchObject(
      {
        name: 'AuthError',
        code: 'SERVICE_UNAVAILABLE',
        message: '后端网关超时',
      },
    )
  })
})
