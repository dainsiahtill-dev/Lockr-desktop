import { bytes } from './codec'
import { E2EEDecryptError } from './errors'

export const AES_GCM_NONCE_LEN = 12
export const AES_GCM_TAG_LEN = 16

export async function importAesGcmKey(rawKey: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

export async function aesGcmEncrypt(
  key: CryptoKey,
  nonce: Uint8Array,
  plaintext: Uint8Array,
  aad?: Uint8Array
): Promise<Uint8Array> {
  const out = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonce,
      additionalData: aad,
      tagLength: 128,
    },
    key,
    plaintext
  )
  return new Uint8Array(out)
}

export async function aesGcmDecrypt(
  key: CryptoKey,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
  aad?: Uint8Array
): Promise<Uint8Array> {
  try {
    const out = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: aad,
        tagLength: 128,
      },
      key,
      ciphertext
    )
    return new Uint8Array(out)
  } catch {
    throw new E2EEDecryptError('Decryption failed (wrong key or tampered data)')
  }
}

export function buildNonce(prefix8: Uint8Array, counter: number): Uint8Array {
  const nonce = new Uint8Array(12)
  nonce.set(prefix8, 0)
  // big-endian counter
  nonce[8] = (counter >>> 24) & 0xff
  nonce[9] = (counter >>> 16) & 0xff
  nonce[10] = (counter >>> 8) & 0xff
  nonce[11] = counter & 0xff
  return nonce
}

export function u32le(n: number): Uint8Array {
  const out = new Uint8Array(4)
  out[0] = n & 0xff
  out[1] = (n >>> 8) & 0xff
  out[2] = (n >>> 16) & 0xff
  out[3] = (n >>> 24) & 0xff
  return out
}

export function buildChunkAAD(magic: Uint8Array, version: number, fileId16: Uint8Array, chunkIndex: number, isFinal: boolean): Uint8Array {
  return bytes.concat(
    magic,
    new Uint8Array([version & 0xff]),
    fileId16,
    u32le(chunkIndex >>> 0),
    new Uint8Array([isFinal ? 1 : 0])
  )
}
