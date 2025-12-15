import { defineStore } from 'pinia'
import { api } from '../lib/api'
import { useWsStore } from './wsStore'
import { decodeJwtPayload } from '../lib/jwt'

type UserProfile = {
  id: string
  email?: string
  username?: string
  nickname?: string
  avatarUrl?: string
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    accessToken: localStorage.getItem('aurora_access') || '',
    refreshToken: localStorage.getItem('aurora_refresh') || '',
    user: null as UserProfile | null,
    loading: false,
    initialized: false,
  }),

  getters: {
    isAuthed: (state) => !!state.accessToken,
  },

  actions: {
    async init() {
      if (this.initialized) return
      this.initialized = true
      if (!this.accessToken) return
      await this.fetchMe()
      const ws = useWsStore()
      ws.connect(this.accessToken)
    },

    async register(email: string, password: string, username?: string) {
      this.loading = true
      try {
        const res = await api<{ accessToken: string, refreshToken: string, user?: UserProfile }>('/auth/register', {
          method: 'POST',
          body: { email, password, username }
        })
        this.accessToken = res.accessToken
        this.refreshToken = res.refreshToken
        localStorage.setItem('aurora_access', res.accessToken)
        localStorage.setItem('aurora_refresh', res.refreshToken)
        this.user = res.user || null
        await this.fetchMe()
        useWsStore().connect(this.accessToken)
      } finally {
        this.loading = false
      }
    },

    async login(emailOrUsername: string, password: string) {
      this.loading = true
      try {
        const res = await api<{ accessToken: string, refreshToken: string, user?: UserProfile }>('/auth/login', {
          method: 'POST',
          body: { emailOrUsername, password }
        })
        this.accessToken = res.accessToken
        this.refreshToken = res.refreshToken
        localStorage.setItem('aurora_access', res.accessToken)
        localStorage.setItem('aurora_refresh', res.refreshToken)
        if (res.user) this.user = res.user
        await this.fetchMe()
        useWsStore().connect(this.accessToken)
      } finally {
        this.loading = false
      }
    },

    async fetchMe() {
      if (!this.accessToken) return
      try {
        const res = await api<UserProfile>('/users/me', { token: this.accessToken })
        this.user = res
        // Bind E2EE local state to current user (no key material is fetched from server).
        try {
          const e2ee = (await import('./e2eeStore')).useE2EEStore()
          if (res?.id) e2ee.bindUser(res.id)
        } catch (_) {}
        // sync quota to drive store if available
        try {
          const drive = (await import('./driveStore')).useDriveStore()
          const anyRes: any = res
          if (anyRes?.quota) {
            if (typeof anyRes.quota.total === 'number') drive.capacityBytes = anyRes.quota.total
            if (typeof anyRes.quota.used === 'number') drive.remoteUsed = anyRes.quota.used
            drive.lastQuotaFetchAt = Date.now()
          }
        } catch (_) {}
      } catch (e: any) {
        // /users/me is not required by the E2EE Storage Backend contract; fall back to token claims.
        if (e?.status === 404) {
          const claims = decodeJwtPayload<any>(this.accessToken) || {}
          const id = claims?.id
          if (typeof id === 'string' && id) {
            this.user = {
              id,
              email: typeof claims?.email === 'string' ? claims.email : undefined,
              username: typeof claims?.username === 'string' ? claims.username : undefined,
              nickname: typeof claims?.nickname === 'string' ? claims.nickname : undefined,
            }
            try {
              const e2ee = (await import('./e2eeStore')).useE2EEStore()
              e2ee.bindUser(id)
            } catch (_) {}
            return
          }
          return
        }
        console.warn('Fetch me failed', e)
        await this.logout()
      }
    },

    async updateProfile(payload: { nickname?: string }) {
      if (!this.accessToken) throw new Error('请先登录')
      this.loading = true
      try {
        await api('/users/me', { method: 'PATCH', token: this.accessToken, body: payload })
        await this.fetchMe()
      } finally {
        this.loading = false
      }
    },

    async logout() {
      if (this.refreshToken) {
        try {
          await api('/auth/logout', { method: 'POST', body: { refreshToken: this.refreshToken } })
        } catch (_) {}
      }
      this.forceLogout()
    },

    forceLogout() {
      this.accessToken = ''
      this.refreshToken = ''
      this.user = null
      localStorage.removeItem('aurora_access')
      localStorage.removeItem('aurora_refresh')
      try {
        // Ensure E2EE keys are wiped from memory on logout.
        import('./e2eeStore').then(m => {
          const e2ee = m.useE2EEStore()
          e2ee.lock()
          e2ee.userId = ''
        }).catch(() => {})
      } catch (_) {}
      useWsStore().disconnect()
    }
  }
})
