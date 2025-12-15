import { defineStore } from 'pinia'
import { getBaseURL } from '../lib/api'
import { useDriveStore } from './driveStore'

type WSStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

const toWsUrl = () => {
  try {
    const url = new URL(getBaseURL(), window.location.origin)
    url.protocol = url.protocol.replace('http', 'ws')
    return url.toString().replace(/\/$/, '')
  } catch {
    return 'ws://localhost:5478'
  }
}

export const useWsStore = defineStore('ws', {
  state: () => ({
    status: 'disconnected' as WSStatus,
    socket: null as WebSocket | null,
    heartbeat: null as number | null,
    reconnectTimer: null as number | null,
    lastToken: '' as string,
  }),
  actions: {
    connect(token: string) {
      if (!token) return
      this.lastToken = token
      if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
        return
      }
      const wsUrl = `${toWsUrl()}/ws?token=${encodeURIComponent(token)}`
      this.status = 'connecting'
      const ws = new WebSocket(wsUrl)
      this.socket = ws

      ws.onopen = () => {
        this.status = 'connected'
        this.startHeartbeat()
        this.clearReconnect()
      }
      ws.onerror = () => {
        this.status = 'error'
        this.stopHeartbeat()
      }
      ws.onclose = () => {
        this.status = 'disconnected'
        this.stopHeartbeat()
        this.scheduleReconnect()
      }
      ws.onmessage = (evt) => {
        if (typeof evt.data === 'string') {
          if (evt.data === 'ping' || evt.data.includes('"ping"')) {
            // respond pong
            this.socket?.send('pong')
            return
          }
          if (evt.data === 'pong') return

          try {
            const msg = JSON.parse(evt.data)
            if (msg.type === 'quotaUpdated' && msg.data) {
              const drive = useDriveStore()
              if (typeof msg.data.total === 'number') drive.capacityBytes = msg.data.total
              if (typeof msg.data.used === 'number') drive.remoteUsed = msg.data.used
            } else if (msg.type === 'uploadCompleted' && msg.data) {
              const drive = useDriveStore()
              drive.handleUploadCompleted(msg.data)
            } else if (msg.type === 'offlineTaskUpdated' && msg.data) {
              window.dispatchEvent(new CustomEvent('offline-task-updated', { detail: msg.data }))
            }
          } catch (_) {}
        }
      }
    },

    startHeartbeat() {
      this.stopHeartbeat()
      this.heartbeat = window.setInterval(() => {
        if (this.socket?.readyState === WebSocket.OPEN) {
          this.socket.send('ping')
        }
      }, 20000)
    },

    stopHeartbeat() {
      if (this.heartbeat) {
        clearInterval(this.heartbeat)
        this.heartbeat = null
      }
    },

    scheduleReconnect() {
      if (this.reconnectTimer || !this.lastToken) return
      this.reconnectTimer = window.setTimeout(() => {
        this.reconnectTimer = null
        this.connect(this.lastToken)
      }, 5000)
    },

    clearReconnect() {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer)
        this.reconnectTimer = null
      }
    },

    disconnect() {
      this.stopHeartbeat()
      this.clearReconnect()
      // Prevent reconnect after intentional logout/disconnect
      this.lastToken = ''
      if (this.socket) {
        this.socket.close()
        this.socket = null
      }
      this.status = 'disconnected'
    }
  }
})
