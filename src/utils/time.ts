//纯时间刻度计算、半开区间重叠判定与本地日期格式化工具
//供个人计划筛选、统计、日历与甘特图模块共用，二期保持纯函数签名不变。

//将毫秒数定义为常量，便于人读与跨模块复用
export const FIVE_MINUTES_MS = 5 * 60_000
export const ONE_HOUR_MS = 60 * 60_000
export const ONE_DAY_MS = 24 * ONE_HOUR_MS
export const MAX_VALID_DATE_MS = 8_640_000_000_000_000

//判断未知值是否为落在 JS Date 合法范围内的有限时间戳
export function isValidTimestamp(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Math.abs(value) <= MAX_VALID_DATE_MS
  )
}

//将时间戳向下吸附到最近的 5 分钟刻度边界
export function floorToFiveMinutes(timestamp: number): number {
  return Math.floor(timestamp / FIVE_MINUTES_MS) * FIVE_MINUTES_MS
}
//按 5 分钟毫秒数整除并向下取整，保证日程起止对齐 5 分钟粒度

//判断两个半开时间区间 [startAt, endAt) 与 [rangeStart, rangeEnd) 是否存在交集
export function overlapsTimeRange(
  startAt: number,
  endAt: number,
  rangeStart: number,
  rangeEnd: number,
): boolean {
  return endAt > rangeStart && startAt < rangeEnd
}

//生成默认计划时间段
export function defaultPlanRange(now?: number): {
    startAt: number;
    endAt: number;
} {
    const startAt = floorToFiveMinutes(now ?? Date.now());
    return {
        startAt,
        endAt: startAt + ONE_HOUR_MS
    }
}
//新建日程默认填入一小时，对于当前时间，如果外部有信息就用传入值，否则截取系统时间

//时间段合法校验
export function isValidPlanRange(startAt: number, endAt: number): boolean {
  return isValidTimestamp(startAt) && isValidTimestamp(endAt) && endAt > startAt
}
//拦截 NaN、无限、越界时间戳与结束不晚于开始的情况

//计算本地时区当日零点时间戳
export function getLocalDayStart(timestamp: number): number {
    const date = new Date(timestamp);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

//按本地日历天数偏移零点边界（避免夏令时切换日出现 23/25 小时偏差）
export function addLocalDays(dayStart: number, days: number): number {
    const date = new Date(dayStart);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

//计算本地时区所选日期的半开区间边界 [dayStart, nextDayStart)
export function getLocalDateRange(dateTimestamp: number): { dayStart: number; nextDayStart: number } {
    const dayStart = getLocalDayStart(dateTimestamp);
    return {
        dayStart,
        nextDayStart: addLocalDays(dayStart, 1),
    };
}

//两位数字补零格式化工具
export function padTwoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

//生成本地时区日期键（YYYY-MM-DD），非有限时间戳安全回退 '--'
export function formatLocalDateKey(timestamp: number): string {
  return getLocalDateTimeParts(timestamp).date
}

//时间拆解组件（使用本地 Date 字段直接拼接，避免每次渲染构造 Intl.DateTimeFormat）
function getLocalDateTimeParts(timestamp: number): {
  date: string
  time: string
} {
  if (!Number.isFinite(timestamp)) {
    return { date: '--', time: '--:--' }
  }
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return { date: '--', time: '--:--' }
  }

  const year = String(date.getFullYear()).padStart(4, '0')
  const month = padTwoDigits(date.getMonth() + 1)
  const day = padTwoDigits(date.getDate())
  const hours = padTwoDigits(date.getHours())
  const minutes = padTwoDigits(date.getMinutes())

  return {
    date: `${year}-${month}-${day}`,
    time: `${hours}:${minutes}`,
  }
}

//按本地时区格式化单点时间（YYYY-MM-DD HH:mm）
export function formatPlanDateTime(timestamp: number): string {
  const { date, time } = getLocalDateTimeParts(timestamp)
  return `${date} ${time}`
}

//按本地时区格式化时间段（同日输出 YYYY-MM-DD HH:mm - HH:mm，跨日补齐结束日期）
export function formatPlanRange(startAt: number, endAt: number): string {
  const start = getLocalDateTimeParts(startAt)
  const end = getLocalDateTimeParts(endAt)

  if (start.date === end.date) {
    return `${start.date} ${start.time} - ${end.time}`
  }
  return `${start.date} ${start.time} - ${end.date} ${end.time}`
}