//本组件用于日程字段清洗与类型校验
//

//从TodoConstant.ts导入类型
import { PLAN_STATUSES, type PlanStatus } from '../types/TodoConstant';
//初始化
const VALID_PLAN_STATUSES: ReadonlySet<string> = new Set(PLAN_STATUSES);

//规范化计划标题：去除首尾空白，并将连续空白折叠为单个空格
export function normalizeTitle(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  //只压掉换行与制表符，保留用户输入的空格
}

//规范化计划备注：统一换行符并去除首尾空白
export function normalizeNote(raw: string): string {
  return raw.replace(/\r\n/g, '\n').trim();
  //same
}

//类型守卫：判断未知值是否为合法的 PlanStatus
export function isPlanStatus(value: unknown): value is PlanStatus {
  return typeof value === 'string' && VALID_PLAN_STATUSES.has(value);
}