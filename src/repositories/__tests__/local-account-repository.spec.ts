import { beforeEach, describe, expect, it } from 'vitest'

import { createPasswordSalt, digestPassword, verifyPassword } from '@/utils/password'
import { AccountRepositoryError } from '../account-repository'
import {
  ACCOUNTS_STORAGE_KEY,
  ACCOUNTS_STORAGE_VERSION,
  ADMIN_ACCOUNT,
  DEMO_ACCOUNT,
  LocalAccountRepository,
} from '../local-account-repository'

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

describe('LocalAccountRepository', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('seeds both demo account and preset admin account when storage is empty', async () => {
    const repo = new LocalAccountRepository()
    const accounts = await repo.list()
    const demo = accounts.find((item) => item.email === DEMO_ACCOUNT.email)
    const admin = accounts.find((item) => item.email === ADMIN_ACCOUNT.email)

    expect(accounts).toHaveLength(2)
    expect(demo?.systemRole).toBe('user')
    expect(
      verifyPassword('demo12345', demo?.passwordSalt ?? '', demo?.passwordDigest ?? ''),
    ).toBe(true)
    expect(admin?.email).toBe('575026356@qq.com')
    expect(admin?.displayName).toBe('系统管理员')
    expect(admin?.systemRole).toBe('admin')
    expect(admin?.passwordSalt).toBe(ADMIN_ACCOUNT.passwordSalt)
    expect(admin?.passwordDigest).toBe(ADMIN_ACCOUNT.passwordDigest)
    expect(
      verifyPassword('wrong-admin-pass', admin?.passwordSalt ?? '', admin?.passwordDigest ?? ''),
    ).toBe(false)
    expect(window.localStorage.getItem(ACCOUNTS_STORAGE_KEY)).not.toBeNull()
  })

  it('does not overwrite existing accounts while still resolving preset admin on login', async () => {
    const salt = createPasswordSalt()
    const customAccount = {
      email: 'alice@example.com',
      displayName: 'Alice',
      passwordSalt: salt,
      passwordDigest: digestPassword('correct-horse', salt),
      createdAt: 1763860000100,
    }
    window.localStorage.setItem(
      ACCOUNTS_STORAGE_KEY,
      JSON.stringify({ version: ACCOUNTS_STORAGE_VERSION, accounts: [customAccount] }),
    )

    const repo = new LocalAccountRepository()
    const accounts = await repo.list()

    expect(accounts).toEqual([{ ...customAccount, systemRole: 'user' }])

    const fallbackAdmin = await repo.findByEmail('575026356@qq.com')
    expect(fallbackAdmin?.systemRole).toBe('admin')
    expect(fallbackAdmin?.displayName).toBe('系统管理员')
  })

  it('prefers preset admin credentials even when legacy localStorage has same email with old password', async () => {
    const oldSalt = createPasswordSalt()
    window.localStorage.setItem(
      ACCOUNTS_STORAGE_KEY,
      JSON.stringify({
        version: ACCOUNTS_STORAGE_VERSION,
        accounts: [
          {
            email: ADMIN_ACCOUNT.email,
            displayName: '旧账号',
            passwordSalt: oldSalt,
            passwordDigest: digestPassword('old-other-password', oldSalt),
            createdAt: 1763860000100,
          },
        ],
      }),
    )

    const repo = new LocalAccountRepository()
    const matched = await repo.findByEmail('575026356@qq.com')

    expect(matched?.systemRole).toBe('admin')
    expect(matched?.displayName).toBe('系统管理员')
    expect(matched?.passwordSalt).toBe(ADMIN_ACCOUNT.passwordSalt)
    expect(matched?.passwordDigest).toBe(ADMIN_ACCOUNT.passwordDigest)
    expect(
      verifyPassword('old-other-password', matched?.passwordSalt ?? '', matched?.passwordDigest ?? ''),
    ).toBe(false)
  })

  it('creates an account with normalized email and finds it case-insensitively', async () => {
    const repo = new LocalAccountRepository()
    const salt = createPasswordSalt()
    const created = await repo.create({
      email: '  Alice@Example.COM ',
      displayName: '  Alice  ',
      passwordSalt: salt,
      passwordDigest: digestPassword('correct-horse', salt),
      createdAt: 1763860000200,
    })

    expect(created.email).toBe('alice@example.com')
    expect(created.displayName).toBe('Alice')

    const found = await repo.findByEmail('ALICE@example.com')
    expect(found).toEqual(created)
  })

  it('rejects duplicate normalized emails with EMAIL_TAKEN', async () => {
    const repo = new LocalAccountRepository()
    const salt = createPasswordSalt()

    await expect(
      repo.create({
        email: ' DEMO@photstatt.local ',
        displayName: 'Duplicate Demo',
        passwordSalt: salt,
        passwordDigest: digestPassword('another-pass', salt),
        createdAt: 1763860000300,
      }),
    ).rejects.toMatchObject({
      name: 'AccountRepositoryError',
      code: 'EMAIL_TAKEN',
    })

    await expect(
      repo.create({
        email: '575026356@QQ.COM',
        displayName: 'Fake Admin',
        passwordSalt: salt,
        passwordDigest: digestPassword('another-pass', salt),
        createdAt: 1763860000301,
      }),
    ).rejects.toMatchObject({
      name: 'AccountRepositoryError',
      code: 'EMAIL_TAKEN',
    })
  })

  it('falls back to an empty list on corrupted JSON and allows new registration', async () => {
    window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, '{corrupt-json')
    const repo = new LocalAccountRepository()

    expect(await repo.list()).toEqual([])

    const salt = createPasswordSalt()
    const created = await repo.create({
      email: 'bob@example.com',
      displayName: 'Bob',
      passwordSalt: salt,
      passwordDigest: digestPassword('bob-password', salt),
      createdAt: 1763860000400,
    })

    expect(await repo.list()).toEqual([created])
  })

  it('falls back to an empty list when schema version mismatches', async () => {
    window.localStorage.setItem(
      ACCOUNTS_STORAGE_KEY,
      JSON.stringify({ version: 99, accounts: [DEMO_ACCOUNT] }),
    )
    const repo = new LocalAccountRepository()

    expect(await repo.list()).toEqual([])
  })

  it('throws STORAGE_UNAVAILABLE when writing fails', async () => {
    const repo = new LocalAccountRepository({ storage: createBrokenWriteStorage() })
    const salt = createPasswordSalt()

    await expect(
      repo.create({
        email: 'carol@example.com',
        displayName: 'Carol',
        passwordSalt: salt,
        passwordDigest: digestPassword('carol-pass', salt),
        createdAt: 1763860000500,
      }),
    ).rejects.toBeInstanceOf(AccountRepositoryError)
  })
})
