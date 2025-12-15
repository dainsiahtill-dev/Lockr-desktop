import { defineStore } from 'pinia'
import { getBaseURL } from '../lib/api'
import { base64 } from '../lib/e2ee/codec'
import { deriveMasterKeyArgon2id } from '../lib/e2ee/kdf'
import { deriveDeviceKeys } from '../lib/e2ee/payload'
import { E2EELockedError } from '../lib/e2ee/errors'

type PersistedE2EEConfig = {
  v: 1
  enabled: boolean
  saltB64: string
  deviceId: string
}

const STORAGE_PREFIX = 'aurora_e2ee_v1'

const makeStorageKey = (userId: string) => `${STORAGE_PREFIX}::${getBaseURL()}::${userId}`

const randomBytes = (len: number) => crypto.getRandomValues(new Uint8Array(len))

const randomDeviceId = () => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = randomBytes(16)
  // RFC 4122-ish, but we only need uniqueness (not strict formatting)
  const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const wipe = (buf?: Uint8Array | null) => {
  if (!buf) return
  try {
    buf.fill(0)
  } catch (_) {}
}

export const useE2EEStore = defineStore('e2ee', {
  state: () => ({
    userId: '' as string,
    enabled: false,
    saltB64: '' as string,
    deviceId: '' as string,
    unlocked: false,
    busy: false,
    error: '' as string,

    // Sensitive in-memory keys (never persisted)
    masterKey: null as Uint8Array | null,
    kWrap: null as Uint8Array | null,
    kMeta: null as Uint8Array | null,
  }),

  getters: {
    configured: (s) => !!s.saltB64 && !!s.deviceId,
    isEnabled: (s) => !!s.enabled,
    isUnlocked: (s) => !!s.enabled && !!s.unlocked,
  },

  actions: {
    bindUser(userId: string) {
      this.userId = userId || ''
      this.load()
    },

    load() {
      this.error = ''
      this.enabled = false
      this.saltB64 = ''
      this.deviceId = ''
      this.lock()
      if (!this.userId) return
      try {
        const raw = localStorage.getItem(makeStorageKey(this.userId))
        if (!raw) return
        const parsed = JSON.parse(raw) as PersistedE2EEConfig
        if (parsed?.v !== 1) return
        this.enabled = !!parsed.enabled
        this.saltB64 = parsed.saltB64 || ''
        this.deviceId = parsed.deviceId || ''
      } catch (e: any) {
        console.warn('e2ee load failed', e)
      }
    },

    save() {
      if (!this.userId) return
      const cfg: PersistedE2EEConfig = {
        v: 1,
        enabled: !!this.enabled,
        saltB64: this.saltB64,
        deviceId: this.deviceId,
      }
      try {
        localStorage.setItem(makeStorageKey(this.userId), JSON.stringify(cfg))
      } catch (e) {
        console.warn('e2ee save failed', e)
      }
    },

    async setup(password: string) {
      if (!this.userId) throw new Error('请先登录后再启用端到端加密')
      this.busy = true
      this.error = ''
      try {
        this.enabled = true
        if (!this.saltB64) this.saltB64 = base64.encode(randomBytes(16))
        if (!this.deviceId) this.deviceId = randomDeviceId()
        this.save()
        await this.unlock(password)
      } finally {
        this.busy = false
      }
    },

    async enable() {
      if (!this.userId) throw new Error('请先登录后再启用端到端加密')
      this.enabled = true
      if (!this.deviceId) this.deviceId = randomDeviceId()
      if (!this.saltB64) this.saltB64 = base64.encode(randomBytes(16))
      this.save()
    },

    async disable() {
      this.enabled = false
      this.lock()
      this.save()
    },

    lock() {
      this.unlocked = false
      wipe(this.masterKey)
      wipe(this.kWrap)
      wipe(this.kMeta)
      this.masterKey = null
      this.kWrap = null
      this.kMeta = null
    },

    async unlock(password: string) {
      if (!this.enabled) throw new Error('端到端加密未启用')
      if (!this.userId) throw new Error('请先登录')
      if (!this.saltB64 || !this.deviceId) throw new Error('端到端加密未初始化')
      this.busy = true
      this.error = ''
      try {
        const salt = base64.decode(this.saltB64)
        const masterKey = await deriveMasterKeyArgon2id(password, salt)
        const derived = await deriveDeviceKeys({ masterKey, deviceId: this.deviceId })
        this.masterKey = masterKey
        this.kWrap = derived.kWrap
        this.kMeta = derived.kMeta
        this.unlocked = true
      } catch (e: any) {
        this.lock()
        this.error = e?.message || '解锁失败'
        throw e
      } finally {
        this.busy = false
      }
    },

    requireUnlocked() {
      if (!this.isUnlocked || !this.kWrap || !this.kMeta) {
        throw new E2EELockedError('端到端加密未解锁')
      }
    },

    exportRecoveryKey(): string {
      if (!this.isUnlocked || !this.masterKey) throw new E2EELockedError('端到端加密未解锁')
      // WARNING: this is extremely sensitive; do not upload anywhere.
      return `AURORA_E2EE_RECOVERY_V1:${base64.encode(this.masterKey)}`
    },

    async importRecoveryKey(payload: string) {
      if (!this.enabled) throw new Error('请先启用端到端加密')
      if (!this.userId) throw new Error('请先登录')
      this.busy = true
      this.error = ''
      try {
        const raw = (payload || '').trim()
        const prefix = 'AURORA_E2EE_RECOVERY_V1:'
        const b64 = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw
        const masterKey = base64.decode(b64)
        if (masterKey.length !== 32) throw new Error('恢复密钥格式不正确')
        if (!this.deviceId) this.deviceId = randomDeviceId()
        if (!this.saltB64) this.saltB64 = base64.encode(randomBytes(16))
        const derived = await deriveDeviceKeys({ masterKey, deviceId: this.deviceId })
        this.masterKey = masterKey
        this.kWrap = derived.kWrap
        this.kMeta = derived.kMeta
        this.unlocked = true
        this.save()
      } finally {
        this.busy = false
      }
    }
  }
})

