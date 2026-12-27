//一期本地演示用密码长度校验与轻量摘要工具（非生产级密码哈希）
//二期接入后端认证时整文件删除，密码哈希改由服务端 Argon2/bcrypt 完成。

export const PASSWORD_MIN_BYTES = 8
export const PASSWORD_MAX_BYTES = 72

const utf8Encoder = new TextEncoder()

//按 UTF-8 字节数校验密码长度是否位于 8–72 字节区间
export function isPasswordLengthValid(password: string): boolean {
  const bytes = utf8Encoder.encode(password).length
  return bytes >= PASSWORD_MIN_BYTES && bytes <= PASSWORD_MAX_BYTES
}

//生成 16 字节十六进制随机盐值
export function createPasswordSalt(): string {
  const bytes = new Uint8Array(16)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
//优先使用 Web Crypto 随机字节，极端缺失环境降级避免抛 ReferenceError

export function digestPassword(password: string, salt: string): string {
  const input = `${salt}:${password}`
  let h1 = 0x811c9dc5
  let h2 = 0x01000193

  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193)
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b)
  }

  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

export function verifyPassword(password: string, salt: string, digest: string): boolean {
  return digestPassword(password, salt) === digest
}
