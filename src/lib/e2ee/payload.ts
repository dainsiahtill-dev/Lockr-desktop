import { base64, utf8 } from './codec'
import { AES_GCM_NONCE_LEN, aesGcmDecrypt, aesGcmEncrypt, importAesGcmKey } from './aesgcm'
import { hkdfInfo, hkdfSha256 } from './kdf'
import { E2EEDecryptError, E2EEFormatError } from './errors'

export type E2EEEncryptedBlob = string // nonceB64.cipherB64

export type E2EEFileMetaPlain = {
  v: 1
  fileId: string // base64(16)
  name: string
  parentId?: string | null
  mimeType?: string
  size: number
  lastModified?: number
}

export type E2EEKeyPackage = {
  v: 1
  deviceId: string
  wrappedFileKey: string // nonceB64.cipherB64 (AES-GCM over 32-byte K_file)
}

export type E2EEPackage = {
  v: 1
  scheme: 'aurora-client-e2ee'
  chunkSize: number
  meta: E2EEEncryptedBlob
  keys: E2EEKeyPackage[]
}

const HKDF_SALT = utf8.toBytes('Aurora E2EE v1 HKDF salt')

export async function deriveDeviceKeys(input: { masterKey: Uint8Array, deviceId: string }) {
  const kDevice = await hkdfSha256(input.masterKey, HKDF_SALT, hkdfInfo.deviceKey(input.deviceId), 32)
  const kWrap = await hkdfSha256(kDevice, new Uint8Array(), hkdfInfo.wrapKey(), 32)
  const kMeta = await hkdfSha256(kDevice, new Uint8Array(), hkdfInfo.metaKey(), 32)
  return {
    kDevice,
    kWrap,
    kMeta,
  }
}

export async function encryptMeta(input: { kMeta: Uint8Array, meta: E2EEFileMetaPlain }): Promise<E2EEEncryptedBlob> {
  const key = await importAesGcmKey(input.kMeta)
  const nonce = crypto.getRandomValues(new Uint8Array(AES_GCM_NONCE_LEN))
  const plaintext = utf8.toBytes(JSON.stringify(input.meta))
  const ciphertext = await aesGcmEncrypt(key, nonce, plaintext)
  return `${base64.encode(nonce)}.${base64.encode(ciphertext)}`
}

export async function decryptMeta(input: { kMeta: Uint8Array, blob: E2EEEncryptedBlob }): Promise<E2EEFileMetaPlain> {
  const [nonceB64, cipherB64] = (input.blob || '').split('.')
  if (!nonceB64 || !cipherB64) throw new E2EEFormatError('Bad meta blob')
  const key = await importAesGcmKey(input.kMeta)
  const nonce = base64.decode(nonceB64)
  const ciphertext = base64.decode(cipherB64)
  const plaintext = await aesGcmDecrypt(key, nonce, ciphertext)
  try {
    const parsed = JSON.parse(utf8.fromBytes(plaintext))
    if (!parsed || parsed.v !== 1 || typeof parsed.name !== 'string' || typeof parsed.fileId !== 'string') {
      throw new Error('bad meta')
    }
    return parsed as E2EEFileMetaPlain
  } catch {
    throw new E2EEDecryptError('Decryption succeeded but metadata is invalid')
  }
}

export async function wrapFileKey(input: {
  kWrap: Uint8Array
  deviceId: string
  fileKey: Uint8Array
  fileIdB64: string
}): Promise<E2EEKeyPackage> {
  if (input.fileKey.length !== 32) throw new Error('fileKey must be 32 bytes')
  const key = await importAesGcmKey(input.kWrap)
  const nonce = crypto.getRandomValues(new Uint8Array(AES_GCM_NONCE_LEN))
  const aad = utf8.toBytes(`Aurora E2EE v1 wrap:${input.deviceId}:${input.fileIdB64}`)
  const ciphertext = await aesGcmEncrypt(key, nonce, input.fileKey, aad)
  return {
    v: 1,
    deviceId: input.deviceId,
    wrappedFileKey: `${base64.encode(nonce)}.${base64.encode(ciphertext)}`,
  }
}

export async function unwrapFileKey(input: {
  kWrap: Uint8Array
  deviceId: string
  wrappedFileKey: string
  fileIdB64: string
}): Promise<Uint8Array> {
  const [nonceB64, cipherB64] = (input.wrappedFileKey || '').split('.')
  if (!nonceB64 || !cipherB64) throw new E2EEFormatError('Bad wrapped file key blob')
  const key = await importAesGcmKey(input.kWrap)
  const nonce = base64.decode(nonceB64)
  const ciphertext = base64.decode(cipherB64)
  const aad = utf8.toBytes(`Aurora E2EE v1 wrap:${input.deviceId}:${input.fileIdB64}`)
  const fileKey = await aesGcmDecrypt(key, nonce, ciphertext, aad)
  if (fileKey.length !== 32) throw new E2EEDecryptError('Unwrapped file key has invalid length')
  return fileKey
}

export function serializePackage(pkg: E2EEPackage): string {
  return JSON.stringify(pkg)
}

export function parsePackage(raw: unknown): E2EEPackage {
  if (!raw) throw new E2EEFormatError('Missing E2EE package')
  let obj: any
  try {
    obj = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    throw new E2EEFormatError('Invalid E2EE package JSON')
  }
  if (obj?.v !== 1 || obj?.scheme !== 'aurora-client-e2ee' || typeof obj?.chunkSize !== 'number') {
    throw new E2EEFormatError('Unknown E2EE package format')
  }
  if (typeof obj?.meta !== 'string' || !Array.isArray(obj?.keys)) throw new E2EEFormatError('Invalid E2EE package fields')
  return obj as E2EEPackage
}

export function pickKeyPackage(pkg: E2EEPackage, deviceId: string): E2EEKeyPackage | null {
  const hit = pkg.keys.find(k => k?.v === 1 && k?.deviceId === deviceId && typeof k?.wrappedFileKey === 'string')
  return hit || null
}
