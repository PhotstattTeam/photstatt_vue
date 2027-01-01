//账号邮箱、密码与显示名的统一格式常量、校验函数与表单规则
//LoginView、RegisterView 与 AuthStore 共用本文件，避免规则分叉。

import type { FormItemRule } from 'photstatt-ui'

import { isPasswordLengthValid, PASSWORD_MAX_BYTES, PASSWORD_MIN_BYTES } from './password'

export const MAX_EMAIL_LENGTH = 254
export const MAX_DISPLAY_NAME_LENGTH = 50
export const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

//将邮箱转为去空格小写格式
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

//按 Unicode 码点校验长度（与 AuthStore 保持一致）
export function countCodePoints(value: string): number {
  return [...value].length
}

//校验已规范化邮箱是否非空、未超长且符合基础格式
export function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && BASIC_EMAIL_PATTERN.test(email)
}

//生成邮箱字段表单校验规则
export function createEmailRules(): FormItemRule[] {
  return [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const normalized = typeof value === 'string' ? normalizeEmail(value) : ''
        if (!normalized) return new Error('请输入邮箱地址')
        if (!isValidEmail(normalized)) {
          return new Error('请输入合法的邮箱地址')
        }
        return true
      },
    },
  ]
}

//生成注册密码字段表单校验规则（校验非空与 8–72 字节长度，提示文案面向用户保持通俗）
export function createPasswordRules(): FormItemRule[] {
  return [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const raw = typeof value === 'string' ? value : ''
        if (!raw) return new Error('请输入密码')
        if (!isPasswordLengthValid(raw)) {
          return new Error(
            `密码长度须为 ${PASSWORD_MIN_BYTES}–${PASSWORD_MAX_BYTES} 字节（约 8–72 个英文字符或 3–24 个汉字）`,
          )
        }
        return true
      },
    },
  ]
}

//生成登录密码字段表单校验规则（仅校验非空，避免前端硬拦历史密码或暴露策略边界）
export function createLoginPasswordRules(): FormItemRule[] {
  return [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const raw = typeof value === 'string' ? value : ''
        if (!raw) return new Error('请输入密码')
        return true
      },
    },
  ]
}

//生成显示名字段表单校验规则
export function createDisplayNameRules(): FormItemRule[] {
  return [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value) => {
        const trimmed = typeof value === 'string' ? value.trim() : ''
        const length = countCodePoints(trimmed)
        if (length < 1) return new Error('请输入显示名')
        if (length > MAX_DISPLAY_NAME_LENGTH) {
          return new Error(`显示名不能超过 ${MAX_DISPLAY_NAME_LENGTH} 个字符`)
        }
        return true
      },
    },
  ]
}
