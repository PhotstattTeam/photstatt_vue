//令令令申申申申申，快速哈希不是生产级哈希，第二期一定要删，一定要删

export const PASSWORD_MIN_BYTES = 8
export const PASSWORD_MAX_BYTES = 72

export function isPasswordLengthValid(password: string): boolean {
  const bytes = new TextEncoder().encode(password).length
  return bytes >= PASSWORD_MIN_BYTES && bytes <= PASSWORD_MAX_BYTES
}

export function createPasswordSalt(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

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
