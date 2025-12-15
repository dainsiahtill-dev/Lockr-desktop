const base64UrlToBase64 = (input: string) => {
  const b64 = (input || '').replace(/-/g, '+').replace(/_/g, '/')
  const pad = b64.length % 4
  return pad ? b64 + '='.repeat(4 - pad) : b64
}

export function decodeJwtPayload<T = any>(token: string): T | null {
  try {
    const parts = (token || '').split('.')
    if (parts.length < 2) return null
    const payloadPart = parts[1]
    const b64 = base64UrlToBase64(payloadPart)
    const binary = atob(b64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const json = new TextDecoder().decode(bytes)
    return JSON.parse(json) as T
  } catch {
    return null
  }
}

