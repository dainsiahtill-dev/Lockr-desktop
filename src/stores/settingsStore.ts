import { defineStore } from 'pinia'
import { getBaseURL, setBaseURL, resetBaseURL } from '../lib/api'

export type EncryptionConfig = {
  enabled: boolean
  algo?: string
  iv?: string
  keyPackages?: string
  filenameEnc?: string
  contentHashEnc?: string
}

export const useSettingsStore = defineStore('settings', {
  state: () => ({
    serverUrl: getBaseURL(),
    configured: false,
    encryption: {
      enabled: false,
      algo: '',
      iv: '',
      keyPackages: '',
      filenameEnc: '',
      contentHashEnc: ''
    } as EncryptionConfig
  }),
  actions: {
    load() {
      try {
        const raw = localStorage.getItem('aurora_settings')
        if (raw) {
          const data = JSON.parse(raw)
          if (data.serverUrl) {
            this.serverUrl = data.serverUrl
            setBaseURL(data.serverUrl)
            this.configured = true
          }
          if (data.encryption) {
            // Only restore non-sensitive toggles; skip key material for safety
            this.encryption.enabled = !!data.encryption.enabled
            this.encryption.algo = data.encryption.algo || ''
          }
          if (typeof data.configured === 'boolean') {
            this.configured = data.configured
          }
        }
      } catch (_) {}
    },
    save() {
      try {
        const safeEncryption = {
          enabled: this.encryption.enabled,
          algo: this.encryption.algo
        }
        localStorage.setItem('aurora_settings', JSON.stringify({
          serverUrl: this.serverUrl,
          configured: this.configured,
          encryption: safeEncryption
        }))
      } catch (_) {}
    },
    setServerUrl(url: string) {
      const trimmed = (url || '').trim()
      this.serverUrl = trimmed || getBaseURL()
       // mark configured once user explicitly saves
      this.configured = true
      setBaseURL(this.serverUrl)
      this.save()
    },
    resetServerUrl() {
      resetBaseURL()
      this.serverUrl = getBaseURL()
      this.configured = true
      this.save()
    },
    setEncryption(cfg: EncryptionConfig) {
      this.encryption = { ...this.encryption, ...cfg }
      this.save()
    }
  }
})
