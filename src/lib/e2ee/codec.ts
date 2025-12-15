const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export const utf8 = {
  toBytes: (value: string) => textEncoder.encode(value),
  fromBytes: (bytes: Uint8Array) => textDecoder.decode(bytes),
}

export const bytes = {
  concat: (...parts: Uint8Array[]) => {
    const total = parts.reduce((sum, p) => sum + p.length, 0)
    const out = new Uint8Array(total)
    let offset = 0
    for (const part of parts) {
      out.set(part, offset)
      offset += part.length
    }
    return out
  },
}

export const base64 = {
  encode: (input: Uint8Array) => {
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < input.length; i += chunkSize) {
      binary += String.fromCharCode(...input.subarray(i, i + chunkSize))
    }
    return btoa(binary)
  },
  decode: (input: string) => {
    const binary = atob((input || '').trim())
    const out = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
    return out
  }
}

