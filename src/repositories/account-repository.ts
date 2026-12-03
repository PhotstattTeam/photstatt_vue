//定义账号仓储契约，并统一储存错误类
//拉取账号数据结构定义
import type { LocalAccount } from '@/types/Account'

//错误码类型
export type AccountErrorCode = 
    | 'EMAIL_TAKEN' //邮箱占用
    | 'VALIDATION_ERROR' //数据验证错误
    | 'STORAGE_UNAVAILABLE' //存储不可用(比如网络断开，localstorge被禁用)

//统一仓储异常类
export class AccountRepositoryError extends Error {
    readonly code: AccountErrorCode

    constructor(code: AccountErrorCode, message: string) {
        super(message)
        this.name = 'AccountRepositoryError'
        this.code = code
    }
}
//接后续开发，409/500也能被报错

//账号仓储接口
export interface AccountRepository {
    findByEmail(email: string): Promise<LocalAccount | null>
    create(account: LocalAccount): Promise<LocalAccount>
    list(): Promise<LocalAccount[]>
}
//实现全异步签名，接口返回值统一包装为promise，方便后续扩展为远程仓储（比如云端数据库）
//提示：后续只需要替换注入的实例为RemoteAccountRepository即可，无需修改业务逻辑
