import { AES_GCM_TAG_LEN, aesGcmDecrypt, aesGcmEncrypt, buildChunkAAD, buildNonce, importAesGcmKey } from './aesgcm'
import { E2EE_ALG_AES_256_GCM_CHUNKED, E2EE_HEADER_LEN, E2EE_MAGIC, E2EE_VERSION, buildFileHeader, parseFileHeader } from './fileFormat'
import { E2EEFormatError } from './errors'
import { base64 } from './codec'

export type ChunkedFileHeader = ReturnType<typeof parseFileHeader>

export const DEFAULT_CHUNK_SIZE = 512 * 1024

export function calcNumChunks(plaintextSize: number, chunkSize: number): number {
  if (!Number.isFinite(plaintextSize) || plaintextSize < 0) throw new E2EEFormatError('Invalid plaintextSize')
  if (!Number.isFinite(chunkSize) || chunkSize <= 0) throw new E2EEFormatError('Invalid chunkSize')
  return Math.ceil(plaintextSize / chunkSize)
}

export function calcCiphertextSize(plaintextSize: number, chunkSize: number): number {
  const numChunks = calcNumChunks(plaintextSize, chunkSize)
  return E2EE_HEADER_LEN + plaintextSize + numChunks * AES_GCM_TAG_LEN
}

export function calcChunkPlainLen(plaintextSize: number, chunkSize: number, chunkIndex: number): number {
  const start = chunkIndex * chunkSize
  if (start >= plaintextSize) return 0
  return Math.min(chunkSize, plaintextSize - start)
}

export function calcChunkCipherLen(plainLen: number): number {
  return plainLen + AES_GCM_TAG_LEN
}

export function calcExpectedCipherOffset(headerLen: number, plaintextSize: number, chunkSize: number, chunkIndex: number): number {
  // Offset at the start of chunkIndex (after header).
  const fullChunks = Math.min(chunkIndex, Math.floor(plaintextSize / chunkSize))
  const fullCipher = fullChunks * (chunkSize + AES_GCM_TAG_LEN)
  const remainderPlain = Math.max(0, plaintextSize - fullChunks * chunkSize)
  const remainderChunks = chunkIndex - fullChunks
  if (remainderChunks <= 0) return headerLen + fullCipher
  // Only one remainder chunk can exist.
  if (remainderChunks > 1) throw new E2EEFormatError('chunkIndex exceeds total chunks')
  const lastPlain = remainderPlain
  return headerLen + fullCipher + calcChunkCipherLen(lastPlain)
}

export async function createFileEncryptor(input: { fileKey: Uint8Array, plaintextSize: number, chunkSize?: number }) {
  const chunkSize = input.chunkSize ?? DEFAULT_CHUNK_SIZE
  const fileId16 = crypto.getRandomValues(new Uint8Array(16))
  const noncePrefix8 = crypto.getRandomValues(new Uint8Array(8))
  const header = buildFileHeader({
    alg: E2EE_ALG_AES_256_GCM_CHUNKED,
    chunkSize,
    noncePrefix8,
    fileId16,
    plaintextSize: input.plaintextSize,
  })
  const key = await importAesGcmKey(input.fileKey)
  const fileIdB64 = base64.encode(fileId16)
  return {
    header,
    chunkSize,
    fileIdB64,
    encryptChunk: async (chunkIndex: number, plaintextChunk: Uint8Array, isFinal: boolean) => {
      const nonce = buildNonce(noncePrefix8, chunkIndex)
      const aad = buildChunkAAD(E2EE_MAGIC, E2EE_VERSION, fileId16, chunkIndex, isFinal)
      return aesGcmEncrypt(key, nonce, plaintextChunk, aad)
    }
  }
}

export async function createFileEncryptorFromHeader(input: { fileKey: Uint8Array, header: Uint8Array }) {
  const parsed = parseFileHeader(input.header)
  if (parsed.alg !== E2EE_ALG_AES_256_GCM_CHUNKED) throw new E2EEFormatError('Unsupported E2EE algorithm')
  const key = await importAesGcmKey(input.fileKey)
  const fileIdB64 = base64.encode(parsed.fileId16)
  return {
    header: input.header,
    chunkSize: parsed.chunkSize,
    fileIdB64,
    encryptChunk: async (chunkIndex: number, plaintextChunk: Uint8Array, isFinal: boolean) => {
      const nonce = buildNonce(parsed.noncePrefix8, chunkIndex)
      const aad = buildChunkAAD(E2EE_MAGIC, E2EE_VERSION, parsed.fileId16, chunkIndex, isFinal)
      return aesGcmEncrypt(key, nonce, plaintextChunk, aad)
    }
  }
}

export async function createFileDecryptor(input: { fileKey: Uint8Array, header: Uint8Array }) {
  const parsed = parseFileHeader(input.header)
  if (parsed.alg !== E2EE_ALG_AES_256_GCM_CHUNKED) throw new E2EEFormatError('Unsupported E2EE algorithm')
  const key = await importAesGcmKey(input.fileKey)
  return {
    header: parsed,
    decryptChunk: async (chunkIndex: number, ciphertextChunk: Uint8Array, isFinal: boolean) => {
      const nonce = buildNonce(parsed.noncePrefix8, chunkIndex)
      const aad = buildChunkAAD(E2EE_MAGIC, E2EE_VERSION, parsed.fileId16, chunkIndex, isFinal)
      return aesGcmDecrypt(key, nonce, ciphertextChunk, aad)
    }
  }
}
