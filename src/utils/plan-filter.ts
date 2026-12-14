//个人计划词条、日期与标签筛选纯函数
//二期后端检索继续沿用此筛选口径。

import type { PersonalPlan, PlanTag } from '@/types/TodoConstant'

//定义列表筛选条件结构
export interface PlanFilterCriteria {
  keyword?: string
  date?: number | null
  tag?: string | null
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

//规范化待筛选的标签名称
function normalizeTagFilter(tag?: string | null): string {
  return typeof tag === 'string' ? tag.trim().toLowerCase() : ''
}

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
  const hasTag = normalizeTagFilter(criteria.tag).length > 0
  return hasKeyword || hasDate || hasTag
}

//拼接待检索的计划文本内容
function buildPlanSearchHaystack(
  plan: Pick<PersonalPlan, 'title' | 'note'> & { tags?: readonly PlanTag[] },
): string {
  const tagText = Array.isArray(plan.tags) ? plan.tags.map((tag) => tag.label).join('\n') : ''
  return `${plan.title}\n${plan.note}\n${tagText}`.toLowerCase()
}
//用换行拼接各字段，避免跨字段边界把标题末尾和备注/标签开头拼成误匹配词

//校验计划是否命中全部关键词
export function matchesPlanKeyword(
  plan: Pick<PersonalPlan, 'title' | 'note'> & { tags?: readonly PlanTag[] },
  keyword?: string,
): boolean {
  const tokens = tokenizeKeyword(keyword)
  if (tokens.length === 0) return true

  const haystack = buildPlanSearchHaystack(plan)
  return tokens.every((token) => haystack.includes(token))
}

//校验计划是否包含指定标签
export function matchesPlanTag(
  plan: { tags?: readonly PlanTag[] },
  tagLabel?: string | null,
): boolean {
  const normalizedTarget = normalizeTagFilter(tagLabel)
  if (!normalizedTarget) return true
  if (!Array.isArray(plan.tags) || plan.tags.length === 0) return false
  return plan.tags.some((tag) => tag.label.trim().toLowerCase() === normalizedTarget)
}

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

//组合筛选个人计划列表
export function filterPlans(
  plans: readonly PersonalPlan[],
  criteria: PlanFilterCriteria,
): PersonalPlan[] {
  const tokens = tokenizeKeyword(criteria.keyword)
  const dateRange =
    typeof criteria.date === 'number' && Number.isFinite(criteria.date)
      ? getLocalDateRange(criteria.date)
      : null
  const normalizedTag = normalizeTagFilter(criteria.tag)

  if (tokens.length === 0 && !dateRange && !normalizedTag) {
    return [...plans]
  }

  return plans.filter((plan) => {
    if (tokens.length > 0) {
      const haystack = buildPlanSearchHaystack(plan)
      if (!tokens.every((token) => haystack.includes(token))) {
        return false
      }
    }

    if (dateRange) {
      if (!(plan.endAt > dateRange.dayStart && plan.startAt < dateRange.nextDayStart)) {
        return false
      }
    }

    if (normalizedTag) {
      if (!matchesPlanTag(plan, normalizedTag)) {
        return false
      }
    }

    return true
  })
}
//始终返回新数组且保持原列表排序，不修改调用方传入数据
