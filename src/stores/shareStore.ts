import { defineStore } from 'pinia'
import { shareApi } from '../lib/endpoints'
import { useAuthStore } from './authStore'

export type ShareAccess = 'view' | 'download' | 'edit'
export type ShareVisibility = 'link' | 'internal'

export interface ShareMember {
  userId?: string
  role?: string
  permission: 'view' | 'edit' | 'upload'
}

export interface ShareFileSummary {
  id: string
  name: string
  size: number
  parentId?: string | null
  mimeType?: string
  type?: 'file' | 'folder'
}

export interface ShareInfo {
  id: string
  ownerId: string
  fileIds: string[]
  fileCount?: number
  hasMoreFiles?: boolean
  files?: ShareFileSummary[]
  shareUrl?: string
  access: ShareAccess
  visibility: ShareVisibility
  allowReshare: boolean
  passwordProtected: boolean
  expiresAt?: string | null
  downloadCount?: number
  lastAccessAt?: string | null
  createdAt?: string
  members?: ShareMember[]
}

export interface ShareLog {
  userId?: string | null
  fileId: string
  ip?: string
  event: string
  createdAt: string
}

export interface ResolveResult {
  files: any[]
  access: ShareAccess
  allowReshare: boolean
  visibility: ShareVisibility
}

export const useShareStore = defineStore('share', {
  state: () => ({
    shares: [] as ShareInfo[],
    loading: false,
    creating: false,
    logs: {} as Record<string, ShareLog[]>,
    resolving: false
  }),

  actions: {
    async listShares() {
      const auth = useAuthStore()
      if (!auth.accessToken) throw new Error('请先登录')
      this.loading = true
      try {
        const res = await shareApi.list(auth.accessToken)
        this.shares = res as ShareInfo[]
      } finally {
        this.loading = false
      }
    },

    async createShare(payload: {
      fileIds: string[]
      access: ShareAccess
      visibility?: ShareVisibility
      allowReshare?: boolean
      password?: string
      expiresAt?: string
      members?: ShareMember[]
    }) {
      const auth = useAuthStore()
      if (!auth.accessToken) throw new Error('请先登录')
      this.creating = true
      try {
        const res = await shareApi.create(auth.accessToken, payload)
        const info = res as ShareInfo
        this.shares = [info, ...this.shares]
        return info
      } finally {
        this.creating = false
      }
    },

    async revokeShare(id: string) {
      const auth = useAuthStore()
      if (!auth.accessToken) throw new Error('请先登录')
      await shareApi.revoke(auth.accessToken, id)
      this.shares = this.shares.filter(s => s.id !== id)
      delete this.logs[id]
    },

    async resolveShare(id: string, password?: string) {
      const auth = useAuthStore()
      this.resolving = true
      try {
        const res = await shareApi.resolve(id, password, auth.accessToken || undefined)
        return res as ResolveResult
      } finally {
        this.resolving = false
      }
    },

    async fetchShareLogs(id: string) {
      const auth = useAuthStore()
      if (!auth.accessToken) throw new Error('请先登录')
      const res = await shareApi.logs(auth.accessToken, id)
      this.logs[id] = res as ShareLog[]
      return this.logs[id]
    },

    async downloadSharedFile(shareId: string, fileId: string, password?: string) {
      const auth = useAuthStore()
      const res = await shareApi.downloadFile(shareId, fileId, password, auth.accessToken || undefined)
      if (!res.ok) {
        throw new Error(`下载失败 ${res.status}`)
      }
      return res.blob()
    }
  }
})
