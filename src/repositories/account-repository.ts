//定义账号仓储抽象接口与统一异常类
//二期接入后端认证时保留此契约，仅替换仓储实现。

import type { LocalAccount } from '@/types/Account'

//错误码类型
export type AccountErrorCode =
  | 'EMAIL_TAKEN' //邮箱占用
  | 'VALIDATION_ERROR' //数据验证错误
  | 'STORAGE_UNAVAILABLE' //存储不可用（如网络断开或本地存储被禁用）

//统一仓储异常类
export class AccountRepositoryError extends Error {
  readonly code: AccountErrorCode

  constructor(code: AccountErrorCode, message: string) {
    super(message)
    this.name = 'AccountRepositoryError'
    this.code = code
  }
}

//账号仓储接口
export interface AccountRepository {
  findByEmail(email: string): Promise<LocalAccount | null>
  create(account: LocalAccount): Promise<LocalAccount>
  list(): Promise<LocalAccount[]>
}
//全异步签名便于二期无缝切换为远程 HTTP 仓储实现
