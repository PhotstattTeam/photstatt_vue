//个人计划词条与有效日期检索纯函数
//二期切后端检索时可复用此筛选口径。

import type { PersonalPlan } from '@/types/TodoConstant'

//定义列表筛选条件结构
export interface PlanFilterCriteria {
  keyword?: string
  date?: number | null
}

//将检索词条拆分为规范化关键词列表
function tokenizeKeyword(keyword?: string): string[] {
  if (!keyword) return []
  return keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
}
//按任意空白分词并转小写，单词等价于普通子串，多词按 AND 组合匹配

//计算本地时区所选日期的半开区间边界
function getLocalDateRange(dateTimestamp: number): { dayStart: number; nextDayStart: number } {
  const date = new Date(dateTimestamp)
  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const nextDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()
  return { dayStart, nextDayStart }
}
//用本地日历加一天而非固定加 24 小时，避免夏令时切换日出现边界偏差

//判断是否存在已生效的筛选条件
export function hasActivePlanFilter(criteria: PlanFilterCriteria): boolean {
  const hasKeyword = tokenizeKeyword(criteria.keyword).length > 0
  const hasDate = typeof criteria.date === 'number' && Number.isFinite(criteria.date)
  return hasKeyword || hasDate
}

//判断计划标题或备注是否命中全部关键词
export function matchesPlanKeyword(
  plan: Pick<PersonalPlan, 'title' | 'note'>,
  keyword?: string,
): boolean {
  const tokens = tokenizeKeyword(keyword)
  if (tokens.length === 0) return true

  const haystack = `${plan.title}\n${plan.note}`.toLowerCase()
  return tokens.every((token) => haystack.includes(token))
}
//用换行拼接标题与备注，避免跨字段边界把标题末尾和备注开头拼成误匹配词

//判断计划在指定本地日期内是否处于有效时段
export function isPlanActiveOnDate(
  plan: Pick<PersonalPlan, 'startAt' | 'endAt'>,
  dateTimestamp: number,
): boolean {
  if (!Number.isFinite(dateTimestamp)) return true
  const { dayStart, nextDayStart } = getLocalDateRange(dateTimestamp)
  return plan.endAt > dayStart && plan.startAt < nextDayStart
}
//采用半开区间 [dayStart, nextDayStart) 重叠判定，跨天计划可命中，零点刚结束的不误算

//按词条与有效日期组合筛选个人计划
export function filterPlans(
  plans: readonly PersonalPlan[],
  criteria: PlanFilterCriteria,
): PersonalPlan[] {
  const tokens = tokenizeKeyword(criteria.keyword)
  const dateRange =
    typeof criteria.date === 'number' && Number.isFinite(criteria.date)
      ? getLocalDateRange(criteria.date)
      : null

  if (tokens.length === 0 && !dateRange) {
    return [...plans]
  }

  return plans.filter((plan) => {
    if (tokens.length > 0) {
      const haystack = `${plan.title}\n${plan.note}`.toLowerCase()
      if (!tokens.every((token) => haystack.includes(token))) {
        return false
      }
    }

    if (dateRange) {
      if (!(plan.endAt > dateRange.dayStart && plan.startAt < dateRange.nextDayStart)) {
        return false
      }
    }

    return true
  })
}
//始终返回新数组且保持原列表排序，不修改调用方传入数据
