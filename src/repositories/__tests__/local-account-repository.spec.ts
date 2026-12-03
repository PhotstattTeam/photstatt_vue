import { beforeEach, describe, expect, it } from 'vitest'

import { createPasswordSalt, digestPassword, verifyPassword } from '@/utils/password'
import { AccountRepositoryError } from '../account-repository'
import {
  ACCOUNTS_STORAGE_KEY,
  ACCOUNTS_STORAGE_VERSION,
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

  it('seeds the demo account when storage is empty', async () => {
    const repo = new LocalAccountRepository()
    const accounts = await repo.list()
    const first = accounts[0]

    expect(accounts).toHaveLength(1)
    expect(first?.email).toBe(DEMO_ACCOUNT.email)
    expect(
      verifyPassword('demo12345', first?.passwordSalt ?? '', first?.passwordDigest ?? ''),
    ).toBe(true)
    expect(window.localStorage.getItem(ACCOUNTS_STORAGE_KEY)).not.toBeNull()
  })

  it('does not overwrite existing accounts when demo account is absent', async () => {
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

    expect(accounts).toEqual([customAccount])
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
