import { argon2id } from 'hash-wasm'
import { utf8 } from './codec'

export type Argon2idParams = Readonly<{
  memoryKiB: number
  iterations: number
  parallelism: number
  hashLength: number
}>

export const DEFAULT_ARGON2ID_PARAMS: Argon2idParams = {
  // Desktop-first defaults; tune as needed for mobile.
  memoryKiB: 64 * 1024, // 64 MiB
  iterations: 3,
  parallelism: 1,
  hashLength: 32,
}

export async function deriveMasterKeyArgon2id(
  password: string,
  salt: Uint8Array,
  params: Argon2idParams = DEFAULT_ARGON2ID_PARAMS
): Promise<Uint8Array> {
  if (!password) throw new Error('E2EE password required')
  if (!(salt instanceof Uint8Array) || salt.length < 16) throw new Error('Invalid Argon2id salt')
  const out = await argon2id({
    password,
    salt,
    parallelism: params.parallelism,
    iterations: params.iterations,
    memorySize: params.memoryKiB,
    hashLength: params.hashLength,
    outputType: 'binary',
  })
  return out
}

export async function hkdfSha256(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  lengthBytes: number
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info,
    },
    keyMaterial,
    lengthBytes * 8
  )
  return new Uint8Array(bits)
}

export const hkdfInfo = {
  deviceKey: (deviceId: string) => utf8.toBytes(`Aurora E2EE v1 K_device:${deviceId}`),
  wrapKey: () => utf8.toBytes('Aurora E2EE v1 K_wrap'),
  metaKey: () => utf8.toBytes('Aurora E2EE v1 K_meta'),
}

