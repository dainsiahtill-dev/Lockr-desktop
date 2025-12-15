import { E2EEFormatError } from './errors'

export const E2EE_MAGIC = new Uint8Array([0x41, 0x55, 0x45, 0x31]) // "AUE1"
export const E2EE_VERSION = 1
export const E2EE_ALG_AES_256_GCM_CHUNKED = 1

export type E2EEFileHeader = Readonly<{
  version: number
  alg: number
  chunkSize: number
  noncePrefix8: Uint8Array
  fileId16: Uint8Array
  plaintextSize: number
}>

export const E2EE_HEADER_LEN = 4 + 1 + 1 + 4 + 8 + 16 + 8

const readU32le = (buf: Uint8Array, off: number) =>
  (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0

const readU64leToNumber = (buf: Uint8Array, off: number) => {
  const lo = readU32le(buf, off)
  const hi = readU32le(buf, off + 4)
  const val = hi * 2 ** 32 + lo
  if (!Number.isSafeInteger(val)) throw new E2EEFormatError('File size exceeds safe integer range')
  return val
}

const writeU32le = (buf: Uint8Array, off: number, n: number) => {
  buf[off] = n & 0xff
  buf[off + 1] = (n >>> 8) & 0xff
  buf[off + 2] = (n >>> 16) & 0xff
  buf[off + 3] = (n >>> 24) & 0xff
}

const writeU64le = (buf: Uint8Array, off: number, n: number) => {
  if (!Number.isSafeInteger(n) || n < 0) throw new E2EEFormatError('Invalid file size')
  const lo = n >>> 0
  const hi = Math.floor(n / 2 ** 32) >>> 0
  writeU32le(buf, off, lo)
  writeU32le(buf, off + 4, hi)
}

export function buildFileHeader(input: {
  alg: number
  chunkSize: number
  noncePrefix8: Uint8Array
  fileId16: Uint8Array
  plaintextSize: number
}): Uint8Array {
  if (input.noncePrefix8.length !== 8) throw new E2EEFormatError('noncePrefix8 must be 8 bytes')
  if (input.fileId16.length !== 16) throw new E2EEFormatError('fileId16 must be 16 bytes')
  const header = new Uint8Array(E2EE_HEADER_LEN)
  header.set(E2EE_MAGIC, 0)
  header[4] = E2EE_VERSION
  header[5] = input.alg & 0xff
  writeU32le(header, 6, input.chunkSize >>> 0)
  header.set(input.noncePrefix8, 10)
  header.set(input.fileId16, 18)
  writeU64le(header, 34, input.plaintextSize)
  return header
}

export function parseFileHeader(header: Uint8Array): E2EEFileHeader {
  if (!(header instanceof Uint8Array) || header.length < E2EE_HEADER_LEN) throw new E2EEFormatError('Missing file header')
  for (let i = 0; i < E2EE_MAGIC.length; i++) {
    if (header[i] !== E2EE_MAGIC[i]) throw new E2EEFormatError('Bad E2EE header magic')
  }
  const version = header[4]
  if (version !== E2EE_VERSION) throw new E2EEFormatError(`Unsupported E2EE version: ${version}`)
  const alg = header[5]
  const chunkSize = readU32le(header, 6)
  if (!Number.isFinite(chunkSize) || chunkSize < 16 * 1024 || chunkSize > 4 * 1024 * 1024) {
    throw new E2EEFormatError('Invalid chunkSize')
  }
  const noncePrefix8 = header.slice(10, 18)
  const fileId16 = header.slice(18, 34)
  const plaintextSize = readU64leToNumber(header, 34)
  return { version, alg, chunkSize, noncePrefix8, fileId16, plaintextSize }
}

