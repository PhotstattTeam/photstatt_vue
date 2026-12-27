//检索关键词分词纯函数：按任意空白拆分并转为小写词条数组
//供计划检索与导航检索共用，保持多词 AND 匹配规则一致

export function tokenizeKeyword(keyword?: string): string[] {
  if (!keyword) return []
  return keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
}
