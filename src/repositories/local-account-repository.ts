import type { LocalAccount } from '@/types/Account'
import { digestPassword } from '@/utils/password'
import { AccountRepositoryError, type AccountRepository } from './account-repository'

export const ACCOUNTS_STORAGE_KEY = 'photstatt.phase1.accounts.v1'
export const ACCOUNTS_STORAGE_VERSION = 1

const MAX_EMAIL_LENGTH = 254
const MAX_DISPLAY_NAME_LENGTH = 50
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// 固定盐值用于同步生成内置演示账号，与 utils/password.ts 的演示摘要算法保持一致。
// 仅用于一期本地演示；二期接入后端认证后整文件删除。
const DEMO_ACCOUNT_SALT = '70686f7473746174742d64656d6f2d31'

export const DEMO_ACCOUNT: Readonly<LocalAccount> = Object.freeze({
  email: 'demo@photstatt.local',
  displayName: '演示用户',
  passwordSalt: DEMO_ACCOUNT_SALT,
  passwordDigest: digestPassword('demo12345', DEMO_ACCOUNT_SALT),
  createdAt: 1763860000000,
})

interface StoredAccountPayload {
  version: number
  accounts: LocalAccount[]
}

export interface LocalAccountRepositoryOptions {
  storage?: Storage
  seedDemo?: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

function charLength(value: string): number {
  return [...value].length
}

function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && BASIC_EMAIL_PATTERN.test(email)
}

function cloneAccount(account: LocalAccount): LocalAccount {
  return { ...account }
}

function toValidAccount(value: unknown): LocalAccount | null {
  if (!isRecord(value)) return null

  const email = typeof value.email === 'string' ? normalizeEmail(value.email) : ''
  const displayName = typeof value.displayName === 'string' ? value.displayName.trim() : ''
  const passwordSalt = typeof value.passwordSalt === 'string' ? value.passwordSalt : ''
  const passwordDigest = typeof value.passwordDigest === 'string' ? value.passwordDigest : ''
  const createdAt = value.createdAt

  if (
    !isValidEmail(email) ||
    charLength(displayName) < 1 ||
    charLength(displayName) > MAX_DISPLAY_NAME_LENGTH ||
    !passwordSalt ||
    !passwordDigest ||
    typeof createdAt !== 'number' ||
    !Number.isFinite(createdAt)
  ) {
    return null
  }

  return {
    email,
    displayName,
    passwordSalt,
    passwordDigest,
    createdAt,
  }
}

function resolveDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * 基于 localStorage 的本地 JSON 账号表仓储（仅一期本地演示，不构成安全边界；二期删除）。
 */
export class LocalAccountRepository implements AccountRepository {
  private readonly storageOverride?: Storage
  private readonly seedDemo: boolean

  constructor(options: LocalAccountRepositoryOptions = {}) {
    this.storageOverride = options.storage
    this.seedDemo = options.seedDemo ?? true
  }

  private getStorage(): Storage | null {
    return this.storageOverride ?? resolveDefaultStorage()
  }

  private writeAccounts(accounts: LocalAccount[]): void {
    const storage = this.getStorage()
    if (!storage) {
      throw new AccountRepositoryError('STORAGE_UNAVAILABLE', '当前环境不支持本地存储')
    }

    const payload: StoredAccountPayload = {
      version: ACCOUNTS_STORAGE_VERSION,
      accounts,
    }

    try {
      storage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(payload))
    } catch {
      throw new AccountRepositoryError(
        'STORAGE_UNAVAILABLE',
        '无法保存本地账号，请检查浏览器存储权限或可用空间',
      )
    }
  }

  private seedInitialAccounts(): LocalAccount[] {
    if (!this.seedDemo) return []

    const seeded = [cloneAccount(DEMO_ACCOUNT)]
    try {
      this.writeAccounts(seeded)
    } catch {
      // 只读存储下允许内存返回演示账号避免首屏异常，注册写入仍会显式报错。
    }
    return seeded
  }

  private readAccounts(): LocalAccount[] {
    const storage = this.getStorage()
    if (!storage) {
      return this.seedDemo ? [cloneAccount(DEMO_ACCOUNT)] : []
    }

    let raw: string | null
    try {
      raw = storage.getItem(ACCOUNTS_STORAGE_KEY)
    } catch {
      return this.seedDemo ? [cloneAccount(DEMO_ACCOUNT)] : []
    }

    if (raw === null) {
      return this.seedInitialAccounts()
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return []
    }

    if (
      !isRecord(parsed) ||
      parsed.version !== ACCOUNTS_STORAGE_VERSION ||
      !Array.isArray(parsed.accounts)
    ) {
      return []
    }

    const seen = new Set<string>()
    const accounts: LocalAccount[] = []
    for (const item of parsed.accounts) {
      const account = toValidAccount(item)
      if (!account || seen.has(account.email)) continue
      seen.add(account.email)
      accounts.push(account)
    }

    if (accounts.length === 0) {
      return this.seedInitialAccounts()
    }

    return accounts
  }

  async list(): Promise<LocalAccount[]> {
    return this.readAccounts().map(cloneAccount)
  }

  async findByEmail(email: string): Promise<LocalAccount | null> {
    const normalized = normalizeEmail(email)
    if (!normalized) return null

    const match = this.readAccounts().find((account) => account.email === normalized)
    return match ? cloneAccount(match) : null
  }

  async create(account: LocalAccount): Promise<LocalAccount> {
    const email = normalizeEmail(account.email)
    const displayName = account.displayName.trim()

    if (!isValidEmail(email)) {
      throw new AccountRepositoryError('VALIDATION_ERROR', '邮箱格式不合法或长度超出限制')
    }
    if (charLength(displayName) < 1 || charLength(displayName) > MAX_DISPLAY_NAME_LENGTH) {
      throw new AccountRepositoryError('VALIDATION_ERROR', '显示名长度须为 1–50 个字符')
    }
    if (!account.passwordSalt || !account.passwordDigest) {
      throw new AccountRepositoryError('VALIDATION_ERROR', '账号密码摘要无效')
    }
    if (!Number.isFinite(account.createdAt)) {
      throw new AccountRepositoryError('VALIDATION_ERROR', '账号创建时间无效')
    }

    const accounts = this.readAccounts()
    if (accounts.some((existing) => existing.email === email)) {
      throw new AccountRepositoryError('EMAIL_TAKEN', '该邮箱已注册')
    }

    const created: LocalAccount = {
      email,
      displayName,
      passwordSalt: account.passwordSalt,
      passwordDigest: account.passwordDigest,
      createdAt: account.createdAt,
    }

    this.writeAccounts([...accounts, created])
    return cloneAccount(created)
  }
}
