import { miscApi } from '../lib/endpoints'
import { defineStore } from 'pinia'

export type StorageMode = 'plain' | 'encrypted' | 'e2ee-passthrough'

export interface ServerMeta {
  name: string
  version: string
  build: string
  node: string
  serverTime: string
  timezone: string
  storageMode: StorageMode
  encryptedModeEnabled: boolean
  maxFileSizeBytes: number
  maxFileSizeHuman: string
  maxFileSizeMB: number
  tusVersion: string
  downloadRateLimitKbps: number
  allowSignup: boolean
  mimeWhitelist: string
  mimeBlacklist: string
}

export const useMetaStore = defineStore('meta', {
  state: () => ({
    meta: null as ServerMeta | null,
    loading: false,
    error: '' as string | null
  }),

  getters: {
    storageMode: (state) => state.meta?.storageMode || 'plain',
    encryptionEnabled: (state) => !!state.meta?.encryptedModeEnabled,
    serverName: (state) => state.meta?.name || '',
    allowSignup: (state) => !!state.meta?.allowSignup,
    maxFileSizeHuman: (state) => state.meta?.maxFileSizeHuman || ''
  },

  actions: {
    async fetchMeta() {
      this.loading = true
      this.error = ''
      try {
        const data = await miscApi.meta()
        this.meta = data as ServerMeta
      } catch (e: any) {
        this.error = e?.message || '无法获取基础信息'
      } finally {
        this.loading = false
      }
    }
  }
})
