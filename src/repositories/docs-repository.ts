//帮助文档仓储抽象接口与统一异常类
//二期接后端文档服务时新增 HttpDocsRepository。

import type { SystemRole } from '@/types/Account'
import type { DocArticle, DocCategory } from '@/types/Docs'

//定义文档仓储错误码类型
export type DocsRepositoryErrorCode = 'NOT_FOUND' | 'FORBIDDEN' | 'LOAD_FAILED'

//定义文档仓储访问上下文
export interface DocsAccessContext {
  role?: SystemRole
}
//二期切后端后改为由服务端令牌裁决角色，前端不再传 role

//定义文档仓储统一异常类
export class DocsRepositoryError extends Error {
  readonly code: DocsRepositoryErrorCode

  constructor(code: DocsRepositoryErrorCode, message: string) {
    super(message)
    this.name = 'DocsRepositoryError'
    this.code = code
  }
}

//定义文档仓储全异步访问契约
export interface DocsRepository {
  listCategories(): Promise<DocCategory[]>
  listArticles(context?: DocsAccessContext): Promise<DocArticle[]>
  getArticleBySlug(slug: string, context?: DocsAccessContext): Promise<DocArticle | null>
}
//返回 Promise 签名与账号、计划仓储一致，便于二期无痛替换远程实现
