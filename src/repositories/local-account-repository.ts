//本地 JSON 账号表仓储与内置账号初始化
//二期接入后端认证后整文件删除。

import {
  isSystemRole,
  PRESET_ADMIN_EMAIL,
  type LocalAccount,
  type SystemRole,
} from '@/types/Account'
import { digestPassword } from '@/utils/password'
import { AccountRepositoryError, type AccountRepository } from './account-repository'

//定义本地账号存储键与字段约束常量
export const ACCOUNTS_STORAGE_KEY = 'photstatt.phase1.accounts.v1'
export const ACCOUNTS_STORAGE_VERSION = 1

const MAX_EMAIL_LENGTH = 254
const MAX_DISPLAY_NAME_LENGTH = 50
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

//定义内置普通演示账号常量
const DEMO_ACCOUNT_SALT = '70686f7473746174742d64656d6f2d31'

export const DEMO_ACCOUNT: Readonly<LocalAccount> = Object.freeze({
  email: 'demo@photstatt.local',
  displayName: '演示用户',
  passwordSalt: DEMO_ACCOUNT_SALT,
  passwordDigest: digestPassword('demo12345', DEMO_ACCOUNT_SALT),
  createdAt: 1763860000000,
  systemRole: 'user',
})
//固定盐值仅用于一期演示，不构成安全边界

//定义内置 0 级系统管理员账号常量
const ADMIN_ACCOUNT_SALT = '70686f7473746174742d61646d696e30'
const ADMIN_ACCOUNT_DIGEST = 'ee0d7259742aa5c7'

export const ADMIN_ACCOUNT: Readonly<LocalAccount> = Object.freeze({
  email: PRESET_ADMIN_EMAIL,
  displayName: '系统管理员',
  passwordSalt: ADMIN_ACCOUNT_SALT,
  passwordDigest: ADMIN_ACCOUNT_DIGEST,
  createdAt: 1763860000001,
  systemRole: 'admin',
})
//登录页不提供管理员快捷按钮，预计算摘要避免源码留存明文密码

//定义本地账号表载荷与构造配置
interface StoredAccountPayload {
  version: number
  accounts: LocalAccount[]
}

export interface LocalAccountRepositoryOptions {
  storage?: Storage
  seedDemo?: boolean
}

//判断未知值是否为普通对象
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

//规范化邮箱为去空格小写格式
function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

//按码点计算字符串长度
function charLength(value: string): number {
  return [...value].length
}

//校验邮箱长度与基础格式
function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && BASIC_EMAIL_PATTERN.test(email)
}

//按字段与预设邮箱解析账号角色
function resolveAccountRole(email: string, rawRole: unknown): SystemRole {
  if (isSystemRole(rawRole)) return rawRole
  return email === ADMIN_ACCOUNT.email ? 'admin' : 'user'
}

//拷贝单条账号对象防止外部修改
function cloneAccount(account: LocalAccount): LocalAccount {
  return { ...account }
}

//构建一期内置预置账号快照列表
function buildSeedAccounts(): LocalAccount[] {
  return [cloneAccount(DEMO_ACCOUNT), cloneAccount(ADMIN_ACCOUNT)]
}

//校验并转换本地存储中的单条账号数据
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
    systemRole: resolveAccountRole(email, value.systemRole),
  }
}

//安全获取浏览器本地存储对象
function resolveDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

//基于 localStorage 的本地账号表仓储实现
export class LocalAccountRepository implements AccountRepository {
  private readonly storageOverride?: Storage
  private readonly seedDemo: boolean

  constructor(options: LocalAccountRepositoryOptions = {}) {
    this.storageOverride = options.storage
    this.seedDemo = options.seedDemo ?? true
  }

  //获取当前生效的存储实例
  private getStorage(): Storage | null {
    return this.storageOverride ?? resolveDefaultStorage()
  }

  //将完整账号列表持久化到本地存储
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

  //初始化内置演示账号与管理员账号
  private seedInitialAccounts(): LocalAccount[] {
    if (!this.seedDemo) return []

    const seeded = buildSeedAccounts()
    try {
      this.writeAccounts(seeded)
    } catch {
      //只读存储下允许内存返回预置账号避免首屏异常
    }
    return seeded
  }

  //读取并清洗本地账号表数据
  private readAccounts(): LocalAccount[] {
    const storage = this.getStorage()
    if (!storage) {
      return this.seedDemo ? buildSeedAccounts() : []
    }

    let raw: string | null
    try {
      raw = storage.getItem(ACCOUNTS_STORAGE_KEY)
    } catch {
      return this.seedDemo ? buildSeedAccounts() : []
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

  //列出本地存储中的全部账号快照
  async list(): Promise<LocalAccount[]> {
    return this.readAccounts().map(cloneAccount)
  }

  //按归一化邮箱查找账号并优先匹配内置管理员
  async findByEmail(email: string): Promise<LocalAccount | null> {
    const normalized = normalizeEmail(email)
    if (!normalized) return null

    if (this.seedDemo && normalized === ADMIN_ACCOUNT.email) {
      return cloneAccount(ADMIN_ACCOUNT)
    }

    const match = this.readAccounts().find((account) => account.email === normalized)
    return match ? cloneAccount(match) : null
  }
  //优先返回内置管理员，避免浏览器历史注册的同名旧账号密码覆盖预设管理员凭据

  //校验并创建新本地账号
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
    if (
      accounts.some((existing) => existing.email === email) ||
      (this.seedDemo && email === ADMIN_ACCOUNT.email)
    ) {
      throw new AccountRepositoryError('EMAIL_TAKEN', '该邮箱已注册')
    }

    const created: LocalAccount = {
      email,
      displayName,
      passwordSalt: account.passwordSalt,
      passwordDigest: account.passwordDigest,
      createdAt: account.createdAt,
      systemRole: resolveAccountRole(email, account.systemRole),
    }

    this.writeAccounts([...accounts, created])
    return cloneAccount(created)
  }
  //禁止通过公开注册占用内置管理员邮箱
}
