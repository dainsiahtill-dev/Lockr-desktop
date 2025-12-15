import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import SparkMD5 from 'spark-md5'
import { api, getBaseURL } from '../lib/api'
import { e2eeStorageApiV1, filesApi, userApi } from '../lib/endpoints'
import { useAuthStore } from './authStore'
import { useE2EEStore } from './e2eeStore'
import { DEFAULT_CHUNK_SIZE, calcCiphertextSize, createFileDecryptor, createFileEncryptor, createFileEncryptorFromHeader } from '../lib/e2ee/chunkedAesGcm'
import { decryptMeta, encryptMeta, parsePackage, pickKeyPackage, serializePackage, unwrapFileKey, wrapFileKey, type E2EEFileMetaPlain, type E2EEPackage } from '../lib/e2ee/payload'
import { base64, utf8 } from '../lib/e2ee/codec'
import { E2EELockedError } from '../lib/e2ee/errors'
import { E2EE_HEADER_LEN, parseFileHeader } from '../lib/e2ee/fileFormat'
// Lazy-created MD5 worker to keep UI responsive on large files
let md5Worker: Worker | null = null
const getMd5Worker = () => {
  if (typeof window === 'undefined') return null
  if (!md5Worker) {
    try {
      md5Worker = new Worker(new URL('../workers/md5Worker.ts', import.meta.url), { type: 'module' })
    } catch (e) {
      console.warn('md5 worker init failed, falling back to main thread', e)
      md5Worker = null
    }
  }
  return md5Worker
}

export type DriveSpace = 'drive' | 'shared' | 'trash'
export type DriveItemType = 'file' | 'folder'

export interface DriveItem {
  id: string
  name: string
  type: DriveItemType
  parent: string
  size: number
  modified: string
  space: DriveSpace
  mimeType?: string
  encrypted?: boolean
  e2ee?: {
    package: E2EEPackage
    meta?: E2EEFileMetaPlain
  }
}

export interface UploadTask {
  id: string
  name: string
  progress: number
  status: 'uploading' | 'done' | 'error' | 'canceled' | 'paused'
  total: number
  uploaded: number
  speedBps: number
  location?: string | null
  file?: File
  controller?: AbortController
  errorMessage?: string
  stage?: 'hashing' | 'instant' | 'upload'
  hash?: string
  finishedAt?: number
  conflictChecked?: boolean
  e2ee?: {
    enabled: true
    fileIdB64: string
    packageJson: string
    headerB64: string
    chunkSize: number
    ciphertextSize: number
  }
}

export interface DownloadTask {
  id: string
  fileId: string
  name: string
  progress: number
  status: 'downloading' | 'done' | 'error' | 'paused' | 'canceled'
  total: number
  downloaded: number
  speedBps: number
  controller?: AbortController
  chunks: Blob[]
  saveHandle?: FileSystemFileHandle | null
  finishedAt?: number
  e2ee?: {
    package: E2EEPackage
    meta: E2EEFileMetaPlain
  }
}

type TransferHistoryItem = {
  id: string
  name: string
  total: number
  progress: number
  status: string
  finishedAt: number
  type: 'upload' | 'download'
}

const mapItem = (raw: any, fallbackParent?: string): DriveItem => ({
  id: raw.id,
  name: raw.name,
  type: raw.type || raw.kind || 'file',
  parent: raw.parentId ?? raw.parent ?? fallbackParent ?? 'root',
  size: raw.size || 0,
  modified: raw.updatedAt || raw.modified || new Date().toISOString(),
  space: raw.space || (raw.isTrashed ? 'trash' : 'drive'),
  mimeType: raw.mimeType || raw.kind
})

const extractEncKeyPackages = (raw: any): unknown => {
  // Server contract is untrusted; treat everything as opaque and optional.
  return (
    raw?.encKeyPackages ??
    raw?.encKeyPackage ??
    raw?.enckp ??
    raw?.encryption?.keyPackages ??
    raw?.encryption?.encKeyPackages ??
    raw?.encryption?.enckp ??
    null
  )
}

type EncryptionMeta = {
  encrypted: boolean
  algo?: string
  iv?: string
  keyPackages?: any
  filenameEnc?: string
  contentHashEnc?: string
}

const fallbackUploadConflictHandler = async (info: { name: string, size: number, folderId: string }) => {
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    const humanFolder = info.folderId === 'root' ? '当前目录' : info.folderId
    const sizeMb = info.size > 0 ? `${(info.size / (1024 * 1024)).toFixed(2)} MB` : '未知大小'
    const decision = window.confirm(`目录 ${humanFolder} 已存在 ${info.name}（${sizeMb}），是否覆盖？`)
    return decision ? 'overwrite' : 'cancel'
  }
  return 'cancel'
}

export const useDriveStore = defineStore('drive', {
  state: () => ({
    currentFolder: 'root',
    items: [] as DriveItem[],
    trashItems: [] as DriveItem[],
    favorites: new Set<string>(),
    favoriteItems: [] as DriveItem[],
    downloads: [] as DownloadTask[],
    lastCreatedItem: null as null | { id: string, parent: string },
    uploadConflictHandler: null as (null | ((info: { name: string, size: number, folderId: string }) => Promise<'overwrite' | 'cancel'>)),
    _conflictCache: new Map<string, Promise<'overwrite' | 'cancel'>>(),
    uploads: [] as UploadTask[],
    capacityBytes: 4 * 1024 * 1024 * 1024,
    remoteUsed: null as number | null,
    quotaFetching: false,
    lastQuotaFetchAt: 0 as number,
    loading: false,
    lastUploadRefreshAt: null as number | null,
    lastUploadRefreshFolder: 'root' as string,
    fileCache: new Map<string, File>(),
    encryptionMeta: null as EncryptionMeta | null,
    transferHistory: {
      uploads: [] as TransferHistoryItem[],
      downloads: [] as TransferHistoryItem[]
    }
  }),

  getters: {
    itemsInCurrent(state) {
      return state.items.filter(i => i.parent === state.currentFolder)
    },
    usedBytes(state) {
      return state.items.filter(i => i.type === 'file' && i.space !== 'trash').reduce((sum, i) => sum + i.size, 0)
    },
    favoritesList(state) {
      return state.favoriteItems
    },
    downloadTasks(state) {
      return state.downloads
    }
  },

  actions: {
    async resolveUploadConflict(file: File, task?: UploadTask, folderIdArg?: string): Promise<'overwrite' | 'cancel'> {
      const folderId = folderIdArg || this.currentFolder || 'root'
      const normalizedName = file.name.toLowerCase()
      const key = task?.id || `${normalizedName}::${file.size}::${folderId}`
      if (this._conflictCache.has(key)) return this._conflictCache.get(key) as Promise<'overwrite' | 'cancel'>
      const handler = this.uploadConflictHandler ?? fallbackUploadConflictHandler
      const p = handler({ name: file.name, size: file.size, folderId })
        .catch(() => 'cancel' as const)
        .finally(() => this._conflictCache.delete(key))
      this._conflictCache.set(key, p)
      return p
    },
    setLastCreated(item?: DriveItem | null) {
      if (item) {
        this.lastCreatedItem = { id: item.id, parent: item.parent || 'root' }
      }
    },

    async computeMd5(file: File) {
      // Prefer worker to avoid blocking UI; fall back to main thread if worker fails
      const worker = getMd5Worker()
      if (worker) {
        try {
          const hash = await new Promise<string>((resolve, reject) => {
            const handleMessage = (evt: MessageEvent) => {
              const data = evt.data
              if (!data || (data.type !== 'md5-result' && data.type !== 'md5-error')) return
              worker.removeEventListener('message', handleMessage)
              worker.removeEventListener('error', handleError)
              if (data.type === 'md5-result') resolve(data.hash)
              else reject(new Error(data.error || 'md5 failed'))
            }
            const handleError = (err: any) => {
              worker.removeEventListener('message', handleMessage)
              worker.removeEventListener('error', handleError)
              reject(err instanceof Error ? err : new Error('md5 worker error'))
            }
            worker.addEventListener('message', handleMessage)
            worker.addEventListener('error', handleError)
            worker.postMessage({ file })
          })
          return hash
        } catch (_) {
          // fallback below
        }
      }

      const chunkSize = 4 * 1024 * 1024
      const spark = new SparkMD5.ArrayBuffer()
      let offset = 0
      let lastTick = Date.now()
      while (offset < file.size) {
        const chunk = file.slice(offset, Math.min(offset + chunkSize, file.size))
        const buf = await chunk.arrayBuffer()
        spark.append(buf)
        offset += chunkSize
        if (Date.now() - lastTick > 30) {
          await new Promise(res => setTimeout(res, 0))
          lastTick = Date.now()
        }
      }
      return spark.end()
    },

    async resolvePath(path: string) {
      const auth = useAuthStore()
      return filesApi.folders.resolve(auth.accessToken, path) as Promise<{ folderId: string | null, segments: { id: string, name: string }[] }>
    },

    getDownloadUrl(item: DriveItem) {
      // Per v1 contract, /files/* auth MUST use Authorization: Bearer <token>.
      // Never put tokens in URLs (will leak via logs/history).
      return `${getBaseURL().replace(/\/$/, '')}/files/${item.id}/download`
    },

    async fetchPreview(
      item: DriveItem,
      options: { rangeStart?: number, rangeEnd?: number, signal?: AbortSignal } = {}
    ) {
      const auth = useAuthStore()
      if (!auth.accessToken) throw new Error('请先登录后再预览')
      const range = options.rangeStart !== undefined
        ? `bytes=${options.rangeStart}-${options.rangeEnd !== undefined ? options.rangeEnd : ''}`
        : undefined
      const res = await filesApi.preview(auth.accessToken, item.id, { range, signal: options.signal })
      if (!res.ok && res.status !== 206) {
        let message = '预览加载失败'
        try {
          const data = await res.clone().json()
          message = data?.message || message
        } catch (_) {
          try {
            const txt = await res.clone().text()
            if (txt) message = txt
          } catch (_) {}
        }
        const err: any = new Error(message)
        err.status = res.status
        throw err
      }
      const contentType = (res.headers.get('Content-Type') || '').toLowerCase()
      if (!contentType.startsWith('image/')) {
        const err: any = new Error('服务器返回的内容不是图片类型，无法预览')
        err.status = res.status
        throw err
      }
      return res.blob()
    },

    async fetchFileBlob(
      item: DriveItem,
      options: { signal?: AbortSignal } = {}
    ) {
      const auth = useAuthStore()
      if (!auth.accessToken) throw new Error('请先登录后再预览')
      const res = await fetch(`${getBaseURL()}/files/${item.id}/download`, {
        method: 'GET',
        signal: options.signal,
        headers: { Authorization: `Bearer ${auth.accessToken}` }
      })
      if (!res.ok) {
        let message = '文件加载失败'
        try {
          const data = await res.clone().json()
          message = data?.message || message
        } catch (_) {
          try {
            const txt = await res.clone().text()
            if (txt) message = txt
          } catch (_) {}
        }
        const err: any = new Error(message)
        err.status = res.status
        throw err
      }
      return res.blob()
    },

    setUploadConflictHandler(fn: ((info: { name: string, size: number, folderId: string }) => Promise<'overwrite' | 'cancel'>) | null) {
      this.uploadConflictHandler = fn
    },

    setEncryptionMeta(meta: EncryptionMeta | null) {
      this.encryptionMeta = meta
    },

    loadTusSessions(): Record<string, { location: string, name: string, size: number, hash?: string, e2ee?: UploadTask['e2ee'] } | string> {
      try {
        return JSON.parse(localStorage.getItem('aurora-tus-sessions') || '{}') || {}
      } catch (_) {
        return {}
      }
    },
    cacheFile(file: File) {
      const key = `${file.name}::${file.size}`
      this.fileCache.set(key, file)
    },
    loadTransferHistory() {
      try {
        const raw = localStorage.getItem('aurora-transfer-history')
        if (!raw) return
        const parsed = JSON.parse(raw)
        if (parsed?.uploads && Array.isArray(parsed.uploads)) this.transferHistory.uploads = parsed.uploads
        if (parsed?.downloads && Array.isArray(parsed.downloads)) this.transferHistory.downloads = parsed.downloads
      } catch (_) {}
    },
    saveTransferHistory() {
      try {
        localStorage.setItem('aurora-transfer-history', JSON.stringify(this.transferHistory))
      } catch (_) {}
    },
    clearTransferHistory(type?: 'upload' | 'download') {
      if (type === 'upload') {
        this.transferHistory.uploads = []
      } else if (type === 'download') {
        this.transferHistory.downloads = []
      } else {
        this.transferHistory = { uploads: [], downloads: [] }
      }
      this.saveTransferHistory()
    },
  archiveUpload(task: UploadTask) {
      // avoid duplicate history entries when multiple callbacks report the same task
      if (this.transferHistory.uploads.find(t => t.id === task.id)) return
      const item: TransferHistoryItem = {
        id: task.id,
        name: task.name,
        total: task.total,
        progress: task.progress,
        status: task.status,
        finishedAt: Date.now(),
        type: 'upload'
      }
      this.transferHistory.uploads = [item, ...this.transferHistory.uploads].slice(0, 30)
      this.saveTransferHistory()
    },
    archiveDownload(task: DownloadTask) {
      const item: TransferHistoryItem = {
        id: task.id,
        name: task.name,
        total: task.total,
        progress: task.progress,
        status: task.status,
        finishedAt: Date.now(),
        type: 'download'
      }
      this.transferHistory.downloads = [item, ...this.transferHistory.downloads].slice(0, 30)
      this.saveTransferHistory()
    },
    removeHistory(type: 'upload' | 'download', id: string) {
      if (type === 'upload') {
        this.transferHistory.uploads = this.transferHistory.uploads.filter(t => t.id !== id)
      } else {
        this.transferHistory.downloads = this.transferHistory.downloads.filter(t => t.id !== id)
      }
      this.saveTransferHistory()
    },
    dismissTransfer(type: 'upload' | 'download', id: string) {
      if (type === 'upload') {
        const task = this.uploads.find(t => t.id === id)
        if (task) this.clearTusSession(task)
        this.uploads = this.uploads.filter(t => t.id !== id)
      } else {
        this.downloads = this.downloads.filter(t => t.id !== id)
      }
    },
    clearFinishedTransfers() {
      const keepStatuses = ['uploading', 'downloading', 'paused']
      // 保留历史视图的独立副本，避免清理进度列表时影响历史
      const historyUploads = [...this.transferHistory.uploads]
      const historyDownloads = [...this.transferHistory.downloads]
      const activeUploads = this.uploads.filter(t => keepStatuses.includes(t.status))
      const activeDownloads = this.downloads.filter(t => keepStatuses.includes(t.status))

      // prune tus sessions: keep only for active uploads
      const sessions = this.loadTusSessions()
      const activeKeys = new Set(
        activeUploads.map(t => `${t.name}::${t.total}::${t.hash || 'nohash'}`)
      )
      Object.keys(sessions).forEach(k => {
        if (!activeKeys.has(k)) delete sessions[k]
      })
      this.saveTusSessions(sessions)

      this.uploads = [...activeUploads]
      this.downloads = [...activeDownloads]

      // 恢复历史数据并持久化，确保进度区清理不影响历史视图
      this.transferHistory.uploads = historyUploads
      this.transferHistory.downloads = historyDownloads
      this.saveTransferHistory()
    },
    saveTusSessions(data: Record<string, { location: string, name: string, size: number, hash?: string, e2ee?: UploadTask['e2ee'] } | string>) {
      try {
        localStorage.setItem('aurora-tus-sessions', JSON.stringify(data))
      } catch (_) {}
    },
    clearTusSession(task?: UploadTask) {
      if (!task) return
      const sessions = this.loadTusSessions()
      const possibleKeys = Object.keys(sessions).filter(k => {
        const parts = k.split('::')
        if (parts.length < 2) return false
        const [name, sizeStr, hashPart] = parts
        const sizeOk = Number(sizeStr) === task.total
        const hashOk = !task.hash || !hashPart || hashPart === task.hash || hashPart === 'nohash'
        return name === task.name && sizeOk && hashOk
      })
      if (!possibleKeys.length) return
      possibleKeys.forEach(k => delete sessions[k])
      this.saveTusSessions(sessions)
    },

    cancelUpload(id: string) {
      const task = this.uploads.find(t => t.id === id)
      if (!task) return
      try {
        task.controller?.abort()
      } catch (_) {}
      task.status = 'canceled'
      task.speedBps = 0
      task.progress = Math.min(task.progress, 99)
      task.location = null
      this.clearTusSession(task)
      this.archiveUpload(task)
      this.uploads = [...this.uploads]
    },

    pauseUpload(id: string) {
      const task = this.uploads.find(t => t.id === id)
      if (!task || task.status !== 'uploading') return
      try {
        task.controller?.abort()
      } catch (_) {}
      task.status = 'paused'
      task.speedBps = 0
      this.uploads = [...this.uploads]
    },

    async resumeUpload(id: string) {
      const task = this.uploads.find(t => t.id === id)
      if (!task || !task.location) return
      if (task.status === 'uploading') return
      try {
        await this.resumeUploadWithFile(task)
      } catch (e: any) {
        task.status = 'error'
        task.errorMessage = e?.message || '恢复上传失败'
        task.controller = undefined
        this.clearTusSession(task)
        this.uploads = [...this.uploads]
        console.error('resume upload failed', e)
      }
    },

    async resumeUploadWithFile(task: UploadTask) {
      if (!task.location) return
      if (task.status === 'uploading') return
      if (!task.file) {
        const cached = this.fileCache.get(`${task.name}::${task.total}`)
        if (cached) {
          task.file = cached
        } else {
          const picked = await this.pickReplacementFile(task)
          if (picked) {
            this.cacheFile(picked)
            task.file = picked
          } else {
            task.status = 'paused'
            task.errorMessage = '需要同名同大小文件才能续传'
            this.uploads = [...this.uploads]
            return
          }
        }
      }
      await this.tusUpload(task.file as File, task)
    },

    setFolder(id: string) {
      this.currentFolder = id || 'root'
    },

    toggleFavorite(id: string) {
      if (this.favorites.has(id)) {
        return this.removeFavorite(id)
      } else {
        return this.addFavorite(id)
      }
    },

    async fetchFavorites() {
      const auth = useAuthStore()
      const list = await filesApi.favorites.list(auth.accessToken)
      const rawList = list as any[]
      const mapped = rawList.map(item => mapItem(item, item.parentId || 'root'))
      const e2ee = useE2EEStore()
      await Promise.all(mapped.map(async (it, idx) => {
        const raw = rawList[idx]
        const pkgRaw = extractEncKeyPackages(raw)
        if (!pkgRaw) return
        try {
          const pkg = parsePackage(pkgRaw)
          it.encrypted = true
          it.e2ee = { package: pkg }
          if (e2ee.isUnlocked && e2ee.kMeta) {
            const meta = await decryptMeta({ kMeta: e2ee.kMeta, blob: pkg.meta })
            it.name = meta.name || it.name
            it.mimeType = meta.mimeType || it.mimeType
            if (typeof meta.size === 'number') it.size = meta.size
            if (typeof meta.parentId === 'string') it.parent = meta.parentId
            it.e2ee.meta = meta
          }
        } catch (_) {}
      }))
      this.favoriteItems = mapped
      this.favorites = new Set(mapped.map(i => i.id))
    },

    async refreshQuotaFromProfile() {
      const auth = useAuthStore()
      if (!auth.accessToken) return
      const now = Date.now()
      if (this.quotaFetching) return
      // short throttle to avoid bursts of /users/me
      if (this.lastQuotaFetchAt && now - this.lastQuotaFetchAt < 5000) return
      this.quotaFetching = true
      try {
        // reuse already-fetched profile if available
        const cached = (auth.user || {}) as any
        const me: any = cached?.quota ? cached : await userApi.me(auth.accessToken)
        if (me?.quota) {
          if (typeof me.quota.total === 'number') this.capacityBytes = me.quota.total
          if (typeof me.quota.used === 'number') this.remoteUsed = me.quota.used
        }
        this.lastQuotaFetchAt = Date.now()
      } catch (e) {
        console.warn('fetch quota failed', e)
      } finally {
        this.quotaFetching = false
      }
    },

    async addFavorite(id: string) {
      const auth = useAuthStore()
      const res = await filesApi.favorites.add(auth.accessToken, id)
      const mapped = mapItem(res, res.parentId || 'root')
      this.favorites.add(mapped.id)
      const existingIdx = this.favoriteItems.findIndex(i => i.id === mapped.id)
      if (existingIdx !== -1) this.favoriteItems[existingIdx] = mapped
      else this.favoriteItems = [mapped, ...this.favoriteItems]
    },

    async removeFavorite(id: string) {
      const auth = useAuthStore()
      await filesApi.favorites.remove(auth.accessToken, id)
      this.favorites.delete(id)
      this.favoriteItems = this.favoriteItems.filter(i => i.id !== id)
    },

    async restorePendingUploads() {
      const auth = useAuthStore()
      if (!auth.accessToken) return
      const sessions = this.loadTusSessions()
      let changed = false
      for (const [key, entry] of Object.entries(sessions)) {
        const parts = key.split('::')
        const parsedName = parts[0]
        const parsedSize = Number(parts[1])
        const parsedHash = parts[2]
        const { location: rawLocation, name, size, hash, e2ee } = typeof entry === 'string'
          ? { location: entry, name: parsedName, size: parsedSize, hash: parsedHash, e2ee: undefined }
          : entry
        if (!name || !Number.isFinite(size)) {
          delete sessions[key]
          changed = true
          continue
        }
          const location = /^https?:\/\//i.test(rawLocation)
          ? rawLocation
          : `${getBaseURL().replace(/\/$/, '')}${rawLocation.startsWith('/') ? rawLocation : `/${rawLocation}`}`

        // Skip if already tracked
        if (this.uploads.find(t => t.name === name && t.total === size)) continue

        // If hash mismatch or missing for a hashed task, discard the session to avoid wrong resumes.
        // E2EE uploads intentionally do not use plaintext hashes.
        if (!e2ee && (hash === 'nohash' || !hash)) {
          delete sessions[key]
          changed = true
          continue
        }

        try {
          const headRes = await fetch(location, {
            method: 'HEAD',
            headers: {
              'Tus-Resumable': '1.0.0',
              'Authorization': `Bearer ${auth.accessToken}`
            }
          })
          if (!headRes.ok) throw new Error('head failed')
          const offset = Number(headRes.headers.get('Upload-Offset') || 0)
          let plainOffset = offset
          if (e2ee?.enabled) {
            try {
              const header = base64.decode(e2ee.headerB64)
              const headerLen = header.length
              if (offset < headerLen) throw new Error('bad offset')
              const fullCipherChunk = e2ee.chunkSize + 16
              const afterHeader = offset - headerLen
              const fullChunks = Math.floor(afterHeader / fullCipherChunk)
              const remainder = afterHeader % fullCipherChunk
              plainOffset = fullChunks * e2ee.chunkSize
              if (remainder !== 0) {
                const lastPlain = size - plainOffset
                const lastCipher = lastPlain + 16
                if (remainder !== lastCipher) throw new Error('misaligned offset')
                plainOffset = size
              }
            } catch {
              delete sessions[key]
              changed = true
              continue
            }
          }
          const task: UploadTask = {
            id: uuidv4(),
            name,
            progress: Math.min(100, Math.round((plainOffset / size) * 100)),
            status: 'paused',
            total: size,
            uploaded: plainOffset,
            speedBps: 0,
            location,
            file: undefined,
            controller: undefined,
            hash,
            e2ee: e2ee?.enabled ? e2ee : undefined
          }
          this.uploads.push(task)
          changed = true
        } catch (_) {
          delete sessions[key]
          changed = true
        }
      }
      if (changed) {
        this.saveTusSessions(sessions)
        this.uploads = [...this.uploads]
      }
    },

    async fetchFolder(parentId?: string) {
      const auth = useAuthStore()
      const e2ee = useE2EEStore()
      const e2eeEnabled = e2ee.isEnabled
      this.loading = true
      try {
        if (e2eeEnabled) {
          const data = await e2eeStorageApiV1.list(auth.accessToken)
          const toIso = (n: any) => {
            const t = typeof n === 'number' ? n : Number(n || 0)
            const ms = t > 1e12 ? t : t * 1000
            return new Date(ms || Date.now()).toISOString()
          }

          const mappedRaw = await Promise.all(data.map(async (row) => {
            const fileId = row?.fileId
            if (!fileId) return null
            try {
              const metaRes = await e2eeStorageApiV1.meta.get(auth.accessToken, fileId)
              const metaCipher = utf8.fromBytes(base64.decode(metaRes.metaBlob))
              const item: DriveItem = {
                id: fileId,
                name: fileId,
                type: 'file',
                parent: 'root',
                size: typeof row?.size === 'number' ? row.size : Number(row?.size || 0),
                modified: toIso(row?.createdAt),
                space: 'drive',
                mimeType: 'application/octet-stream',
                encrypted: true,
                e2ee: {
                  package: { v: 1, scheme: 'aurora-client-e2ee', chunkSize: DEFAULT_CHUNK_SIZE, meta: metaCipher, keys: [] }
                }
              }
              if (e2ee.isUnlocked && e2ee.kMeta) {
                const meta = await decryptMeta({ kMeta: e2ee.kMeta, blob: metaCipher })
                item.name = meta.name || item.name
                item.mimeType = meta.mimeType || item.mimeType
                if (typeof meta.size === 'number') item.size = meta.size
                if (typeof meta.parentId === 'string') item.parent = meta.parentId
                else if (meta.parentId === null) item.parent = 'root'
                item.e2ee!.meta = meta
              }
              return item
            } catch (e: any) {
              // Missing meta => treat as orphan/incomplete and hide from UI.
              if (e?.status === 404) return null
              return null
            }
          }))

          const mapped = mappedRaw.filter(Boolean) as DriveItem[]
          this.items = mapped
          const queryId = parentId && parentId !== 'root' ? parentId : undefined
          this.currentFolder = queryId || 'root'
          if (parentId === this.currentFolder || (!parentId && this.currentFolder === 'root')) {
            this.lastUploadRefreshAt = Date.now()
            this.lastUploadRefreshFolder = this.currentFolder || 'root'
          }
          return
        }

        const queryId = parentId && parentId !== 'root' ? parentId : undefined
        const data = await api<any[]>('/files' + (queryId ? `?parentId=${queryId}` : ''), { token: auth.accessToken })
        const effectiveParent = queryId || this.currentFolder || 'root'
        const mapped = data.map(item => mapItem(item, effectiveParent))
        await Promise.all(mapped.map(async (it, idx) => {
          const raw = data[idx]
          const pkgRaw = extractEncKeyPackages(raw)
          if (!pkgRaw) return
          try {
            const pkg = parsePackage(pkgRaw)
            it.encrypted = true
            it.e2ee = { package: pkg }
            if (e2ee.isUnlocked && e2ee.kMeta) {
              const meta = await decryptMeta({ kMeta: e2ee.kMeta, blob: pkg.meta })
              it.name = meta.name || it.name
              it.mimeType = meta.mimeType || it.mimeType
              if (typeof meta.size === 'number') it.size = meta.size
              if (typeof meta.parentId === 'string') it.parent = meta.parentId
              it.e2ee.meta = meta
            } else if (e2ee.isEnabled) {
              // Locked: keep server fields but mark as encrypted.
            }
          } catch (_) {
            // Not an Aurora client-E2EE package; ignore.
          }
        }))
        this.items = mapped
        this.currentFolder = queryId || 'root'
        // refresh favorite snapshots with latest data
        const updatedFavorites = new Map(this.favoriteItems.map(i => [i.id, i] as [string, DriveItem]))
        for (const it of this.items) {
          if (this.favorites.has(it.id)) {
            updatedFavorites.set(it.id, it)
          }
        }
        this.favoriteItems = [...updatedFavorites.values()]
        if (parentId === this.currentFolder || (!parentId && this.currentFolder === 'root')) {
          this.lastUploadRefreshAt = Date.now()
          this.lastUploadRefreshFolder = this.currentFolder || 'root'
        }
      } catch (e) {
        console.error('fetchFolder failed', e)
      } finally {
        this.loading = false
      }
    },

    async listFolders(parentId?: string) {
      const auth = useAuthStore()
      const queryId = parentId && parentId !== 'root' ? parentId : undefined
      const data = await filesApi.folders.list(auth.accessToken, queryId ?? null) as any[]
      return data.map(item => ({
        id: item.id,
        name: item.name,
        type: 'folder' as const,
        parent: item.parentId ?? 'root',
        size: 0,
        modified: new Date().toISOString(),
        space: 'drive' as const,
        mimeType: 'inode/directory',
        hasChildren: item.hasChildren
      }))
    },

    async fetchTrash() {
      const auth = useAuthStore()
      this.loading = true
      try {
        const data = await api<any[]>('/files/trash', { token: auth.accessToken })
        const mapped = data.map(item => mapItem(item))
        const e2ee = useE2EEStore()
        await Promise.all(mapped.map(async (it, idx) => {
          const raw = data[idx]
          const pkgRaw = extractEncKeyPackages(raw)
          if (!pkgRaw) return
          try {
            const pkg = parsePackage(pkgRaw)
            it.encrypted = true
            it.e2ee = { package: pkg }
            if (e2ee.isUnlocked && e2ee.kMeta) {
              const meta = await decryptMeta({ kMeta: e2ee.kMeta, blob: pkg.meta })
              it.name = meta.name || it.name
              it.mimeType = meta.mimeType || it.mimeType
              if (typeof meta.size === 'number') it.size = meta.size
              if (typeof meta.parentId === 'string') it.parent = meta.parentId
              it.e2ee.meta = meta
            }
          } catch (_) {}
        }))
        this.trashItems = mapped
      } finally {
        this.loading = false
      }
    },

    async createFolderAt(name: string, parentId?: string): Promise<DriveItem | null> {
      const trimmed = name.trim()
      if (!trimmed) return null
      const auth = useAuthStore()
      const effectiveParent = parentId && parentId !== 'root' ? parentId : undefined
      const res = await filesApi.createFolder(auth.accessToken, { name: trimmed, parentId: effectiveParent })
      const item = res ? mapItem(res, effectiveParent || 'root') : null
      this.setLastCreated(item)
      return item
    },

    // 保持原有 API，默认刷新当前目录；文件浏览器等场景可直接调用 createFolderAt
    async createFolder(name: string, parentId?: string) {
      await this.createFolderAt(name, parentId ?? this.currentFolder)
      await this.fetchFolder(this.currentFolder)
    },

    async renameItem(id: string, newName: string, overwrite = false) {
      const auth = useAuthStore()
      await api('/files/rename', { method: 'PATCH', token: auth.accessToken, body: { fileId: id, newName, overwrite } })
      await this.fetchFolder(this.currentFolder)
    },

    async deleteItem(id: string) {
      const auth = useAuthStore()
      await api(`/files/${id}`, { method: 'DELETE', token: auth.accessToken })
      this.items = this.items.filter(i => i.id !== id)
       this.favoriteItems = this.favoriteItems.filter(i => i.id !== id)
      await this.fetchTrash()
    },

    async moveItem(id: string, newParentId?: string | null) {
      const auth = useAuthStore()
      await api('/files/move', { method: 'PATCH', token: auth.accessToken, body: { fileId: id, newParentId: newParentId || null } })
      await this.fetchFolder(this.currentFolder)
    },

    async tryInstantUpload(file: File, task?: UploadTask, overwrite = false, conflictChecked = false): Promise<boolean | 'overwrite'> {
      const auth = useAuthStore()
      if (task) task.stage = 'hashing'
      const hash = await this.computeMd5(file)
      if (task) task.hash = hash
      const body: any = {
        name: file.name,
        hash,
        size: file.size,
        mimeType: file.type || 'application/octet-stream'
      }
      if (this.currentFolder !== 'root') body.parentId = this.currentFolder
      if (overwrite) body.overwrite = true
      const enc = this.encryptionMeta
      if (enc?.encrypted) {
        const keyPackages = enc.keyPackages === undefined
          ? undefined
          : (typeof enc.keyPackages === 'string' ? enc.keyPackages : JSON.stringify(enc.keyPackages))
        body.encryption = {
          encrypted: true,
          algo: enc.algo,
          iv: enc.iv,
          keyPackages,
          filenameEnc: enc.filenameEnc,
          contentHashEnc: enc.contentHashEnc
        }
      }

      const finishSuccess = async (payload: any) => {
        const driveItem = payload?.file ? mapItem(payload.file, this.currentFolder || 'root') : null
        if (payload?.quota?.total !== undefined) this.capacityBytes = payload.quota.total
        if (payload?.quota?.used !== undefined) this.remoteUsed = payload.quota.used
        if (driveItem) {
          this.setLastCreated(driveItem)
          await this.fetchFolder(this.currentFolder === 'root' ? undefined : this.currentFolder)
          this.lastUploadRefreshAt = Date.now()
          this.lastUploadRefreshFolder = this.currentFolder || 'root'
        }
        if (task) {
          task.status = 'done'
          task.progress = 100
          task.uploaded = task.total
          task.speedBps = 0
          task.controller = undefined
          this.archiveUpload(task)
        }
        this.uploads = [...this.uploads]
      }

      const doRequest = async (forceOverwrite = false) => {
        const requestBody = { ...body }
        if (forceOverwrite) requestBody.overwrite = true
        return api<any>('/files/instant', { method: 'POST', token: auth.accessToken, body: requestBody })
      }

      try {
        if (task) task.stage = 'instant'
        const res = await doRequest(overwrite)
        await finishSuccess(res)
        return true
      } catch (e: any) {
        if (e?.status === 404) return false
        if (e?.status === 409) {
          // 服务器的 /files/instant 不支持覆盖，遇到 409 说明有同名文件
          if (conflictChecked) {
            // 已经检查过冲突了，不再弹窗
            if (overwrite) {
              // 用户已经选择覆盖，走 TUS 上传
              return 'overwrite'
            } else {
              // 用户已经选择取消
              if (task) {
                task.status = 'error'
                task.errorMessage = '用户取消覆盖'
                this.uploads = [...this.uploads]
              }
              return true
            }
          }
          // 还没检查过冲突，询问用户
          const decision = await this.resolveUploadConflict(file, task, this.currentFolder || 'root')
          if (decision === 'cancel') {
            if (task) {
              task.status = 'error'
              task.errorMessage = '用户取消覆盖'
              this.uploads = [...this.uploads]
            }
            return true  // 返回 true 表示已处理完（取消了）
          }
          // 用户选择覆盖，返回 'overwrite' 让流程走支持 overwrite 的 TUS 上传
          return 'overwrite'
        }
        if (task) {
          task.status = 'error'
          task.errorMessage = e instanceof Error ? e.message : String(e)
          this.uploads = [...this.uploads]
        }
        return true
      }
    },

    async pickReplacementFile(task: UploadTask): Promise<File | null> {
      return new Promise((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.multiple = false
        input.onchange = () => {
          const file = input.files?.[0]
          if (!file) return resolve(null)
          if (file.name !== task.name || file.size !== task.total) {
            alert('所选文件与原任务名称/大小不匹配，请选择同名同大小文件')
            return resolve(null)
          }
          resolve(file)
        }
        input.click()
      })
    },

    async requestSaveHandle(suggestedName: string) {
      if (typeof window === 'undefined') return null
      const anyWin = window as any
      const picker = anyWin.showSaveFilePicker
      if (typeof picker !== 'function') return null
      try {
        return await picker({
          suggestedName,
        })
      } catch (e: any) {
        // user cancelled
        return null
      }
    },

    async downloadItem(item: DriveItem) {
      const auth = useAuthStore()
      // If already in downloads list, resume it
      const existing = this.downloads.find(d => d.fileId === item.id && d.status !== 'done' && d.status !== 'canceled')
      if (existing) {
        if (!existing.saveHandle) {
          existing.saveHandle = await this.requestSaveHandle(existing.name)
          if (!existing.saveHandle) {
            alert('已取消：未选择保存位置')
            return
          }
        }
        await this.resumeDownload(existing.id)
        return
      }

      const saveHandle = await this.requestSaveHandle(item.name)
      if (!saveHandle) {
        alert('已取消：未选择保存位置')
        return
      }

      const controller = new AbortController()
      const task: DownloadTask = {
        id: uuidv4(),
        fileId: item.id,
        name: item.name,
        progress: 0,
        status: 'downloading',
        total: 0,
        downloaded: 0,
        speedBps: 0,
        controller,
        chunks: []
      }
      task.saveHandle = saveHandle
      this.downloads.unshift(task)
      await this.resumeDownload(task.id, controller)
    },

    async downloadZip(ids: string[], filename = 'download.zip') {
      const auth = useAuthStore()
      const res = await fetch(`${getBaseURL()}/files/download/zip`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ids })
      })
      if (!res.ok) throw new Error('批量下载失败')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    },

    pauseDownload(id: string) {
      const task = this.downloads.find(t => t.id === id)
      if (!task || task.status !== 'downloading') return
      try {
        task.controller?.abort()
      } catch (_) {}
      task.status = 'paused'
      task.speedBps = 0
      this.downloads = [...this.downloads]
    },

    cancelDownload(id: string) {
      const task = this.downloads.find(t => t.id === id)
      if (!task) return
      try {
        task.controller?.abort()
      } catch (_) {}
      task.status = 'canceled'
      task.speedBps = 0
      this.archiveDownload(task)
      this.downloads = this.downloads.filter(t => t.id !== id)
    },

    async resumeDownload(id: string, existingController?: AbortController) {
      const task = this.downloads.find(t => t.id === id)
      if (!task) return
      if (!existingController && task.status === 'downloading') return

      const auth = useAuthStore()
      const controller = existingController || new AbortController()
      task.controller = controller
      task.status = 'downloading'
      task.speedBps = 0
      this.downloads = [...this.downloads]

      const saveBlobToDisk = async (blob: Blob) => {
        if (task.saveHandle && typeof task.saveHandle.createWritable === 'function') {
          const writable = await task.saveHandle.createWritable()
          await writable.write(blob)
          await writable.close()
        } else {
          throw new Error('未选择保存位置，无法保存文件')
        }
      }

      const streamFullDownload = async () => {
        // Reset partial progress because we can't resume without a length
        task.downloaded = 0
        task.progress = 0
        task.chunks = []
        this.downloads = [...this.downloads]

        const res = await fetch(`${getBaseURL()}/files/${task.fileId}/download`, {
          method: 'GET',
          signal: controller.signal,
          headers: { Authorization: `Bearer ${auth.accessToken}` }
        })
        if (!res.ok) throw new Error(`下载失败 ${res.status}`)

        const total = Number(res.headers.get('Content-Length') || 0)
        if (total > 0) task.total = total

        if (!res.body) {
          const blob = await res.blob()
          if (!task.total) task.total = blob.size
          await saveBlobToDisk(blob)
          return
        }

        const reader = res.body.getReader()
        const parts: Uint8Array[] = []
        let received = 0
        let lastTick = { time: Date.now(), bytes: 0 }
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value) {
            parts.push(value)
            received += value.length
            task.downloaded = received
            const now = Date.now()
            const dt = (now - lastTick.time) / 1000
            const db = received - lastTick.bytes
            if (dt > 0) task.speedBps = db / dt
            lastTick = { time: now, bytes: received }
            if (task.total) task.progress = Math.min(100, Math.round((received / task.total) * 100))
            this.downloads = [...this.downloads]
          }
        }
        const blob = new Blob(parts)
        if (!task.total) task.total = received
        await saveBlobToDisk(blob)
        task.chunks = [] // release buffered chunks
        task.finishedAt = Date.now()
      }

      try {
        const e2ee = useE2EEStore()
        if (e2ee.isEnabled) {
          if (!e2ee.isUnlocked || !e2ee.kWrap) throw new E2EELockedError('端到端加密未解锁')

          task.downloaded = 0
          task.progress = 0
          task.total = 0
          task.chunks = []
          this.downloads = [...this.downloads]

          const keyRes = await e2eeStorageApiV1.key.get(auth.accessToken, task.fileId)
          const keysJson = utf8.fromBytes(base64.decode(keyRes.wrappedKeyBlob))
          let keys: any[] = []
          try {
            const parsed = JSON.parse(keysJson)
            if (Array.isArray(parsed)) keys = parsed
          } catch {
            throw new Error('wrappedKeyBlob 不是合法 JSON')
          }
          if (!Array.isArray(keys)) throw new Error('wrappedKeyBlob 格式不正确')

          const res = await fetch(`${getBaseURL()}/files/${task.fileId}/download`, {
            method: 'GET',
            signal: controller.signal,
            headers: { Authorization: `Bearer ${auth.accessToken}` }
          })
          if (!res.ok) throw new Error(`下载失败 ${res.status}`)

          const decryptAndWrite = async (ciphertext: Uint8Array) => {
            const headerBytes = ciphertext.slice(0, E2EE_HEADER_LEN)
            const header = parseFileHeader(headerBytes)
            const fileIdB64 = base64.encode(header.fileId16)
            const kp = keys.find(k => k?.v === 1 && k?.deviceId === e2ee.deviceId && typeof k?.wrappedFileKey === 'string')
            if (!kp) throw new Error('当前设备缺少 wrapped key，无法解密')
            const fileKey = await unwrapFileKey({
              kWrap: e2ee.kWrap!,
              deviceId: e2ee.deviceId,
              wrappedFileKey: kp.wrappedFileKey,
              fileIdB64
            })
            const dec = await createFileDecryptor({ fileKey, header: headerBytes })
            const totalPlain = dec.header.plaintextSize
            task.total = totalPlain
            task.downloaded = 0
            task.progress = totalPlain ? 0 : 100
            this.downloads = [...this.downloads]

            if (!task.saveHandle || typeof task.saveHandle.createWritable !== 'function') {
              throw new Error('未选择保存位置，无法保存文件')
            }
            const writable = await task.saveHandle.createWritable()
            let received = 0
            let lastTick = { time: Date.now(), bytes: 0 }
            let cipherOffset = E2EE_HEADER_LEN
            const numChunks = totalPlain > 0 ? Math.ceil(totalPlain / dec.header.chunkSize) : 0
            try {
              for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
                const plainStart = chunkIndex * dec.header.chunkSize
                const plainLen = Math.min(dec.header.chunkSize, totalPlain - plainStart)
                const cipherLen = plainLen + 16
                const cipherChunk = ciphertext.subarray(cipherOffset, cipherOffset + cipherLen)
                if (cipherChunk.length !== cipherLen) throw new Error('密文长度不足，无法解密')
                const isFinal = chunkIndex === numChunks - 1
                const plainChunk = await dec.decryptChunk(chunkIndex, cipherChunk, isFinal)
                await writable.write(plainChunk)

                cipherOffset += cipherLen
                received += plainChunk.length
                task.downloaded = received
                const now = Date.now()
                const dt = (now - lastTick.time) / 1000
                const db = received - lastTick.bytes
                if (dt > 0) task.speedBps = db / dt
                lastTick = { time: now, bytes: received }
                if (task.total) task.progress = Math.min(100, Math.round((received / task.total) * 100))
                this.downloads = [...this.downloads]
              }
              await writable.close()
            } catch (err) {
              try { await writable.abort() } catch (_) {}
              throw err
            }
            task.finishedAt = Date.now()
          }

          if (!res.body) {
            const buf = new Uint8Array(await res.arrayBuffer())
            await decryptAndWrite(buf)
            task.status = 'done'
            task.progress = 100
            task.speedBps = 0
            this.archiveDownload(task)
            this.downloads = [...this.downloads]
            return
          }

          const reader = res.body.getReader()
          class ByteQueue {
            private parts: Uint8Array[] = []
            private total = 0
            constructor(private r: ReadableStreamDefaultReader<Uint8Array>) {}
            push(v?: Uint8Array) {
              if (!v || v.length === 0) return
              this.parts.push(v)
              this.total += v.length
            }
            async readExactly(n: number): Promise<Uint8Array> {
              while (this.total < n) {
                const { done, value } = await this.r.read()
                if (done) throw new Error('下载中断：密文不足')
                this.push(value)
              }
              const out = new Uint8Array(n)
              let off = 0
              while (off < n) {
                const first = this.parts[0]
                const take = Math.min(first.length, n - off)
                out.set(first.subarray(0, take), off)
                off += take
                this.total -= take
                if (take === first.length) this.parts.shift()
                else this.parts[0] = first.subarray(take)
              }
              return out
            }
          }

          const q = new ByteQueue(reader)
          const headerBytes = await q.readExactly(E2EE_HEADER_LEN)
          const header = parseFileHeader(headerBytes)
          const fileIdB64 = base64.encode(header.fileId16)
          const kp = keys.find(k => k?.v === 1 && k?.deviceId === e2ee.deviceId && typeof k?.wrappedFileKey === 'string')
          if (!kp) throw new Error('当前设备缺少 wrapped key，无法解密')
          const fileKey = await unwrapFileKey({
            kWrap: e2ee.kWrap!,
            deviceId: e2ee.deviceId,
            wrappedFileKey: kp.wrappedFileKey,
            fileIdB64
          })
          const dec = await createFileDecryptor({ fileKey, header: headerBytes })

          const totalPlain = dec.header.plaintextSize
          task.total = totalPlain
          task.downloaded = 0
          task.progress = totalPlain ? 0 : 100
          this.downloads = [...this.downloads]

          if (!task.saveHandle || typeof task.saveHandle.createWritable !== 'function') {
            throw new Error('未选择保存位置，无法保存文件')
          }
          const writable = await task.saveHandle.createWritable()
          let received = 0
          let lastTick = { time: Date.now(), bytes: 0 }
          const numChunks = totalPlain > 0 ? Math.ceil(totalPlain / dec.header.chunkSize) : 0
          try {
            for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
              const plainStart = chunkIndex * dec.header.chunkSize
              const plainLen = Math.min(dec.header.chunkSize, totalPlain - plainStart)
              const cipherLen = plainLen + 16
              const cipherChunk = await q.readExactly(cipherLen)
              const isFinal = chunkIndex === numChunks - 1
              const plainChunk = await dec.decryptChunk(chunkIndex, cipherChunk, isFinal)
              await writable.write(plainChunk)

              received += plainChunk.length
              task.downloaded = received
              const now = Date.now()
              const dt = (now - lastTick.time) / 1000
              const db = received - lastTick.bytes
              if (dt > 0) task.speedBps = db / dt
              lastTick = { time: now, bytes: received }
              if (task.total) task.progress = Math.min(100, Math.round((received / task.total) * 100))
              this.downloads = [...this.downloads]
            }
            await writable.close()
          } catch (err) {
            try { await writable.abort() } catch (_) {}
            throw err
          }

          task.status = 'done'
          task.progress = 100
          task.finishedAt = Date.now()
          task.speedBps = 0
          this.archiveDownload(task)
          this.downloads = [...this.downloads]
          return
        }

        // Head to get total size
        if (!task.total || task.total === 0) {
          try {
            const headRes = await fetch(`${getBaseURL()}/files/${task.fileId}/download`, {
              method: 'HEAD',
              headers: { Authorization: `Bearer ${auth.accessToken}` }
            })
            if (!headRes.ok) throw new Error('获取文件信息失败')
            const len = Number(headRes.headers.get('Content-Length') || 0)
            task.total = len
          } catch (e) {
            console.warn('HEAD request failed, falling back to full download', e)
            await streamFullDownload()
            task.status = 'done'
            task.finishedAt = Date.now()
            task.speedBps = 0
            this.archiveDownload(task)
            this.downloads = [...this.downloads]
            return
          }
        }

        // If we still don't know the length, stream download without range
        if (!task.total || task.total === 0) {
          await streamFullDownload()
          task.status = 'done'
          task.finishedAt = Date.now()
          task.speedBps = 0
          this.archiveDownload(task)
          this.downloads = [...this.downloads]
          return
        }

        const chunkSize = 512 * 1024
        let offset = task.downloaded || 0
        let lastTick = { time: Date.now(), bytes: offset }

        while (offset < task.total) {
          const end = Math.min(task.total - 1, offset + chunkSize - 1)
          const res = await fetch(`${getBaseURL()}/files/${task.fileId}/download`, {
            method: 'GET',
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${auth.accessToken}`,
              Range: `bytes=${offset}-${end}`
            }
          })
          if (!res.ok && res.status !== 206 && res.status !== 200) {
            throw new Error(`下载失败 ${res.status}`)
          }
          const buf = await res.blob()
          task.chunks.push(buf)
          offset += buf.size
          task.downloaded = offset
          task.progress = Math.min(100, Math.round((offset / task.total) * 100))
          const now = Date.now()
          const dt = (now - lastTick.time) / 1000
          const db = offset - lastTick.bytes
          if (dt > 0) task.speedBps = db / dt
          lastTick = { time: now, bytes: offset }
          this.downloads = [...this.downloads]
        }

        const blob = new Blob(task.chunks)
        await saveBlobToDisk(blob)
        task.chunks = [] // release memory after saving

        task.status = 'done'
        task.finishedAt = Date.now()
        task.speedBps = 0
        this.archiveDownload(task)
        this.downloads = [...this.downloads]
      } catch (e: any) {
        if (controller.signal.aborted) {
          if (task.status !== 'canceled') task.status = 'paused'
        } else {
          task.status = 'error'
          task.errorMessage = e?.message || '下载失败'
          console.error('download error', e)
          if (!task.saveHandle && task.errorMessage.includes('未选择保存位置')) {
            alert('未选择保存位置，已取消下载')
          }
        }
        this.downloads = [...this.downloads]
      }
    },

    async purgeItem(id: string) {
      const auth = useAuthStore()
      await api(`/files/trash/${id}`, { method: 'DELETE', token: auth.accessToken })
      this.trashItems = this.trashItems.filter(i => i.id !== id)
      this.favoriteItems = this.favoriteItems.filter(i => i.id !== id)
      this.favorites.delete(id)
    },

    async emptyTrash() {
      const auth = useAuthStore()
      await api('/files/trash', { method: 'DELETE', token: auth.accessToken })
      this.trashItems = []
    },

    async restoreItem(id: string) {
      const auth = useAuthStore()
      await api(`/files/trash/${id}/restore`, { method: 'POST', token: auth.accessToken })
      this.trashItems = this.trashItems.filter(i => i.id !== id)
      await this.fetchFolder(this.currentFolder)
    },

    async uploadFiles(files: FileList | File[]) {
      const list = Array.from(files)
      // Ensure we have the latest listing for conflict check
      await this.fetchFolder(this.currentFolder === 'root' ? undefined : this.currentFolder)
      const parentId = this.currentFolder || 'root'
      for (const file of list) {
        let overwrite = false
        let conflictChecked = false
        const normalizedName = file.name.toLowerCase()
        const conflict = this.items.find(i =>
          i.parent === parentId &&
          i.space !== 'trash' &&
          i.name.toLowerCase() === normalizedName
        )
        if (conflict) {
          const decision = await this.resolveUploadConflict(file, undefined, parentId)
          if (decision === 'cancel') continue
          overwrite = decision === 'overwrite'
          conflictChecked = true // 只有真正检查过冲突才标记
        }
        this.cacheFile(file)
        const existing = this.uploads.find(t =>
          t.name === file.name &&
          t.total === file.size &&
          t.status !== 'done' &&
          t.status !== 'canceled'
        )
        if (existing) {
          existing.file = file
          await this.tusUpload(file, existing, overwrite, conflictChecked)
        } else {
          await this.tusUpload(file, undefined, overwrite, conflictChecked)
        }
      }
    },

  async tusUpload(file: File, existingTask?: UploadTask, overwrite = false, conflictChecked = false) {
      const auth = useAuthStore()
      const e2ee = useE2EEStore()
      const e2eeEnabled = e2ee.isEnabled
      const controller = new AbortController()

      const task: UploadTask = existingTask ?? {
        id: uuidv4(),
        name: file.name,
        progress: 0,
        status: 'uploading',
        total: file.size,
        uploaded: 0,
        speedBps: 0,
        location: null,
        file,
        stage: 'hashing',
        conflictChecked
      }
      task.controller = controller
      task.status = 'uploading'
      task.speedBps = 0
      task.file = file
      if (!existingTask) this.uploads.unshift(task)

      if (e2eeEnabled) {
        // E2EE is enforced entirely on the client; no plaintext upload is allowed.
        if (!e2ee.isUnlocked || !e2ee.kWrap || !e2ee.kMeta) {
          task.status = 'error'
          task.errorMessage = '端到端加密未解锁，无法上传'
          this.uploads = [...this.uploads]
          return
        }
        task.stage = 'upload'
        task.hash = undefined
      }

      // Client-side duplicate check (server no longer returns 409)
      // 只有当还没检查过冲突时才检查
      if (!conflictChecked && !task.conflictChecked) {
        await this.fetchFolder(this.currentFolder === 'root' ? undefined : this.currentFolder)
        const parentId = this.currentFolder || 'root'
        const normalizedName = file.name.toLowerCase()
        const conflict = this.items.some(i =>
          i.parent === parentId &&
          i.space !== 'trash' &&
          i.name.toLowerCase() === normalizedName
        )
        if (conflict) {
          const decision = await this.resolveUploadConflict(file, task, parentId)
          if (decision === 'cancel') {
            task.status = 'error'
            task.errorMessage = '已取消：存在同名文件'
            this.uploads = [...this.uploads]
            return
          }
          overwrite = decision === 'overwrite'
          conflictChecked = true
        }
        task.conflictChecked = true
      } else if (conflictChecked) {
        // 如果在 uploadFiles 中已经检查过，同步状态
        task.conflictChecked = true
      }

      // 秒传尝试
      try {
        if (!e2eeEnabled) task.stage = 'hashing'
        const instantResult = e2eeEnabled ? false : await this.tryInstantUpload(file, task, overwrite, conflictChecked)
        if (instantResult === true) {
          // 秒传成功
          task.status = task.status === 'error' ? task.status : 'done'
          task.progress = 100
          task.uploaded = task.total
          task.speedBps = 0
          task.finishedAt = Date.now()
          this.uploads = [...this.uploads]
          return
        } else if (instantResult === 'overwrite') {
          // 秒传遇到冲突，用户选择覆盖，需要走 TUS 上传
          overwrite = true
        }
        // instantResult = false 说明服务器没有该文件，需要走 TUS 上传
      } catch (e) {
        // 秒传失败不影响后续 tus，除非用户取消覆盖
        if (task.status === 'error') {
          this.uploads = [...this.uploads]
          return
        }
      }

      const toBase64 = (val: string) => btoa(unescape(encodeURIComponent(val)))

      const sessionKey = `${file.name}::${file.size}::${task.hash || 'nohash'}`
      const sessions = this.loadTusSessions()

      const sessionVal = sessions[sessionKey] as any
      const storedObj = sessionVal
        ? (typeof sessionVal === 'string'
            ? { location: sessionVal as string, name: file.name, size: file.size }
            : sessionVal)
        : null

      let location: string | null = task.location ?? storedObj?.location ?? null

      if (e2eeEnabled) {
        // Create (or reuse) file-level E2EE context. This never uploads any raw keys.
        if (!task.e2ee?.enabled && storedObj?.e2ee?.enabled) {
          task.e2ee = storedObj.e2ee
        }
        if (!task.e2ee?.enabled && location) {
          task.status = 'error'
          task.errorMessage = 'E2EE resume context missing; cancel and re-upload'
          this.uploads = [...this.uploads]
          return
        }
        if (!task.e2ee?.enabled) {
          if (!e2ee.kWrap || !e2ee.kMeta) {
            task.status = 'error'
            task.errorMessage = '端到端加密未解锁，无法上传'
            this.uploads = [...this.uploads]
            return
          }
          const fileKey = crypto.getRandomValues(new Uint8Array(32))
          const enc = await createFileEncryptor({
            fileKey,
            plaintextSize: file.size,
            chunkSize: DEFAULT_CHUNK_SIZE
          })
          const metaBlob = await encryptMeta({
            kMeta: e2ee.kMeta,
            meta: {
              v: 1,
              fileId: enc.fileIdB64,
              name: file.name,
              parentId: this.currentFolder === 'root' ? null : this.currentFolder,
              mimeType: file.type || 'application/octet-stream',
              size: file.size,
              lastModified: typeof (file as any).lastModified === 'number' ? (file as any).lastModified : undefined
            }
          })
          const wrapped = await wrapFileKey({
            kWrap: e2ee.kWrap,
            deviceId: e2ee.deviceId,
            fileKey,
            fileIdB64: enc.fileIdB64
          })
          const pkg: E2EEPackage = {
            v: 1,
            scheme: 'aurora-client-e2ee',
            chunkSize: enc.chunkSize,
            meta: metaBlob,
            keys: [wrapped]
          }
          task.e2ee = {
            enabled: true,
            fileIdB64: enc.fileIdB64,
            packageJson: serializePackage(pkg),
            headerB64: base64.encode(enc.header),
            chunkSize: enc.chunkSize,
            ciphertextSize: calcCiphertextSize(file.size, enc.chunkSize)
          }
        } else if (!task.e2ee.ciphertextSize) {
          task.e2ee.ciphertextSize = calcCiphertextSize(file.size, task.e2ee.chunkSize)
        }
      }

      // Upload-Metadata is discarded by the v1 E2EE storage backend and MUST NOT carry any plaintext semantics.
      // Only legacy (non-E2EE) mode uses Upload-Metadata.
      const metadataEntries: string[] = []
      if (!e2eeEnabled) {
        metadataEntries.push(`filename ${toBase64(file.name)}`)
        const mimeType = file.type || 'application/octet-stream'
        metadataEntries.push(`mimeType ${toBase64(mimeType)}`)
        if (this.currentFolder !== 'root') {
          metadataEntries.push(`parentId ${toBase64(this.currentFolder)}`)
        }
        if (overwrite) {
          metadataEntries.push(`overwrite ${toBase64('true')}`)
        }
        if (task.hash) {
          metadataEntries.push(`hash ${toBase64(task.hash)}`)
        }
        const enc = this.encryptionMeta
        if (enc?.encrypted) {
          metadataEntries.push(`encrypted ${toBase64('true')}`)
          if (enc.algo) metadataEntries.push(`encalgo ${toBase64(enc.algo)}`)
          if (enc.iv) metadataEntries.push(`enciv ${toBase64(enc.iv)}`)
          const kpVal = enc.keyPackages === undefined
            ? undefined
            : (typeof enc.keyPackages === 'string' ? enc.keyPackages : JSON.stringify(enc.keyPackages))
          if (kpVal) metadataEntries.push(`enckp ${toBase64(kpVal)}`)
          if (enc.filenameEnc) metadataEntries.push(`encfilename ${toBase64(enc.filenameEnc)}`)
          if (enc.contentHashEnc) metadataEntries.push(`enchashenc ${toBase64(enc.contentHashEnc)}`)
        }
      }

      if (storedObj && task.hash) {
        // Avoid reusing a previous upload id when content hash differs or was unknown.
        if (!storedObj.hash || storedObj.hash !== task.hash) {
          location = null
          delete sessions[sessionKey]
          this.saveTusSessions(sessions)
        }
      }
      const reusedSession = !!location
      const readMessage = async (res: Response) => {
        try {
          const data = await res.json()
          return data?.message || res.statusText
        } catch (_) {
          try {
            return await res.text()
          } catch {
            return res.statusText
          }
        }
      }

      try {
        if (file.size < 0) throw new Error('文件大小非法')
        if (!e2eeEnabled && file.size <= 0) throw new Error('文件大小必须大于 0')
          if (!location) {
            const tusCollectionPath = e2eeEnabled ? 'upload' : 'tus'
            const initHeaders: Record<string, string> = {
              'Tus-Resumable': '1.0.0',
              'Upload-Length': (e2eeEnabled && task.e2ee?.enabled ? task.e2ee.ciphertextSize : file.size).toString(),
              'Authorization': `Bearer ${auth.accessToken}`
            }
            if (!e2eeEnabled && metadataEntries.length) {
              initHeaders['Upload-Metadata'] = metadataEntries.join(',')
            }
            const initRes = await fetch(`${getBaseURL()}/files/${tusCollectionPath}`, {
              method: 'POST',
              signal: controller.signal,
              headers: {
                ...initHeaders
              }
            })
          if (!initRes.ok) {
            const msg = await readMessage(initRes)
            if (initRes.status === 409) {
              let conflict = true
              try {
                const data = await initRes.clone().json()
                if (data?.conflict === false) conflict = false
              } catch (_) {}
              if (conflict) {
                const decision = await this.resolveUploadConflict(file, task, this.currentFolder || 'root')
                if (decision === 'overwrite') {
                  delete sessions[sessionKey]
                  this.saveTusSessions(sessions)
                  task.location = null
                  task.uploaded = 0
                  task.progress = 0
                  task.status = 'uploading'
                  this.uploads = [...this.uploads]
                  return await this.tusUpload(file, task, true)
                } else {
                  task.status = 'error'
                  task.errorMessage = msg || '用户取消覆盖'
                  this.uploads = [...this.uploads]
                  return
                }
              }
            }
            throw new Error(`init upload failed ${initRes.status}: ${msg}`)
          }
          location = initRes.headers.get('Location')
          if (!location) throw new Error('no upload location')
        }

        const tusCollectionPath = e2eeEnabled ? '/files/upload' : '/files/tus'
        const normalize = (loc: string) => {
          const raw = (loc || '').trim()
          if (!raw) throw new Error('no upload location')

          // Absolute URL from server.
          if (/^https?:\/\//i.test(raw)) return raw

          // Protocol-relative URL: `//host/files/upload/<fileId>`
          try {
            if (raw.startsWith('//')) return new URL(raw, getBaseURL()).toString()
          } catch {
            // ignore
          }

          const base = getBaseURL().replace(/\/$/, '')
          const FILE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

          // If server returns a path containing `/files/(tus|upload)/<fileId>`, keep that suffix and join with base.
          const tusPathMatch = raw.match(/(\/?files\/(?:tus|upload)\/[A-Za-z0-9][A-Za-z0-9._-]{0,127})([?#].*)?$/)
          if (tusPathMatch) {
            const path = tusPathMatch[1].startsWith('/') ? tusPathMatch[1] : `/${tusPathMatch[1]}`
            const suffix = tusPathMatch[2] || ''
            return `${base}${path}${suffix}`
          }

          // Otherwise extract last segment as a fileId.
          const cleaned = raw.split(/[?#]/)[0]
          const parts = cleaned.split(/[\\/]/).filter(Boolean)
          const candidate = parts[parts.length - 1] || ''
          if (FILE_ID_RE.test(candidate)) {
            return `${base}${tusCollectionPath}/${candidate}`
          }

          // Fallback join.
          const trimmed = raw.startsWith('/') ? raw : `/${raw}`
          return `${base}${trimmed}`
        }

        location = normalize(location)
        task.location = location
        sessions[sessionKey] = { location, name: file.name, size: file.size, hash: task.hash || 'nohash', e2ee: task.e2ee }
        this.saveTusSessions(sessions)

        // Verify upload exists (avoid using stale IDs)
        const headRes = await fetch(location, {
          method: 'HEAD',
          signal: controller.signal,
          headers: {
            'Tus-Resumable': '1.0.0',
            'Authorization': `Bearer ${auth.accessToken}`
          }
        })
        if (!headRes.ok) {
          const msg = await readMessage(headRes)
          if (reusedSession) {
            delete sessions[sessionKey]
            this.saveTusSessions(sessions)
            task.location = null
            task.uploaded = 0
            task.progress = 0
            this.uploads = [...this.uploads]
            return await this.tusUpload(file, task)
          }
          throw new Error(`upload not found ${headRes.status}: ${msg}`)
        }
        const headOffset = Number(headRes.headers.get('Upload-Offset') || 0)
        const headLength = Number(headRes.headers.get('Upload-Length') || 0)
        const expectedLength = e2eeEnabled && task.e2ee?.enabled ? task.e2ee.ciphertextSize : file.size
        if (headLength && headLength !== expectedLength) {
          delete sessions[sessionKey]
          this.saveTusSessions(sessions)
          task.location = null
          task.uploaded = 0
          task.progress = 0
          this.uploads = [...this.uploads]
          return await this.tusUpload(file, task, overwrite)
        }

        let plainOffsetForUi = headOffset
        if (e2eeEnabled && task.e2ee?.enabled) {
          const header = base64.decode(task.e2ee.headerB64)
          const headerLen = header.length
          if (headOffset < 0 || headOffset > expectedLength) throw new Error('invalid upload offset')
          if (headOffset > 0 && headOffset < headerLen) throw new Error('invalid upload offset (partial header)')

          const fullCipherChunk = task.e2ee.chunkSize + 16
          const afterHeader = Math.max(0, headOffset - headerLen)
          const fullChunks = Math.floor(afterHeader / fullCipherChunk)
          const remainder = afterHeader % fullCipherChunk
          plainOffsetForUi = fullChunks * task.e2ee.chunkSize
          if (remainder !== 0) {
            const lastPlain = file.size - plainOffsetForUi
            const lastCipher = lastPlain + 16
            if (remainder !== lastCipher) throw new Error('invalid upload offset (misaligned)')
            plainOffsetForUi = file.size
          }
        }

        task.uploaded = plainOffsetForUi
        task.progress = Math.min(100, Math.round((plainOffsetForUi / file.size) * 100))
        this.uploads = [...this.uploads]

        // Smaller chunk for smoother progress updates
        const chunkSize = e2eeEnabled && task.e2ee?.enabled ? task.e2ee.chunkSize : 512 * 1024
        let cipherOffset = headOffset
        let plainOffset = plainOffsetForUi
        let lastTick = { time: Date.now(), bytes: plainOffsetForUi }
        task.stage = 'upload'

        if (e2eeEnabled && task.e2ee?.enabled) {
          if (!e2ee.kWrap) throw new E2EELockedError('端到端加密未解锁')
          const headerBytes = base64.decode(task.e2ee.headerB64)
          const pkg = parsePackage(task.e2ee.packageJson)
          const kp = pickKeyPackage(pkg, e2ee.deviceId)
          if (!kp) throw new Error('missing wrapped key for this device')
          const fileKey = await unwrapFileKey({
            kWrap: e2ee.kWrap,
            deviceId: e2ee.deviceId,
            wrappedFileKey: kp.wrappedFileKey,
            fileIdB64: task.e2ee.fileIdB64
          })
          const enc = await createFileEncryptorFromHeader({ fileKey, header: headerBytes })

          if (cipherOffset === 0) {
            const res = await fetch(location, {
              method: 'PATCH',
              signal: controller.signal,
              headers: {
                'Tus-Resumable': '1.0.0',
                'Content-Type': 'application/offset+octet-stream',
                'Upload-Offset': '0',
                'Authorization': `Bearer ${auth.accessToken}`
              },
              body: new Blob([headerBytes])
            })
            if (!res.ok) {
              const msg = await readMessage(res)
              throw new Error(`upload failed ${res.status}: ${msg}`)
            }
            const expected = headerBytes.length
            const newOffset = Number(res.headers.get('Upload-Offset') || expected)
            if (newOffset !== expected) throw new Error('server reported unexpected upload offset')
            cipherOffset = newOffset
          } else if (cipherOffset < headerBytes.length) {
            throw new Error('invalid upload offset (partial header)')
          }

          let chunkIndex = Math.floor(plainOffset / chunkSize)
          while (plainOffset < file.size) {
            const plainChunk = file.slice(plainOffset, plainOffset + chunkSize)
            const plainBytes = new Uint8Array(await plainChunk.arrayBuffer())
            const isFinal = plainOffset + plainBytes.length >= file.size
            const cipherBytes = await enc.encryptChunk(chunkIndex, plainBytes, isFinal)

            const res = await fetch(location, {
              method: 'PATCH',
              signal: controller.signal,
              headers: {
                'Tus-Resumable': '1.0.0',
                'Content-Type': 'application/offset+octet-stream',
                'Upload-Offset': cipherOffset.toString(),
                'Authorization': `Bearer ${auth.accessToken}`
              },
              body: new Blob([cipherBytes])
            })
            if (!res.ok) {
              const msg = await readMessage(res)
              throw new Error(`upload failed ${res.status}: ${msg}`)
            }
            const expected = cipherOffset + cipherBytes.length
            const newOffset = Number(res.headers.get('Upload-Offset') || expected)
            if (newOffset !== expected) throw new Error('server reported unexpected upload offset')
            cipherOffset = newOffset

            plainOffset += plainBytes.length
            chunkIndex += 1

            task.uploaded = plainOffset
            const now = Date.now()
            const dt = (now - lastTick.time) / 1000
            const db = plainOffset - lastTick.bytes
            if (dt > 0) task.speedBps = db / dt
            lastTick = { time: now, bytes: plainOffset }
            task.progress = Math.min(100, Math.round((plainOffset / file.size) * 100))
            this.uploads = [...this.uploads]
          }
        } else {
          // Plain tus upload (legacy)
          let offset = headOffset
          while (offset < file.size) {
            const chunk = file.slice(offset, offset + chunkSize)
            const res = await fetch(location, {
              method: 'PATCH',
              signal: controller.signal,
              headers: {
                'Tus-Resumable': '1.0.0',
                'Content-Type': 'application/offset+octet-stream',
                'Upload-Offset': offset.toString(),
                'Authorization': `Bearer ${auth.accessToken}`
              },
              body: chunk
            })
            if (!res.ok) {
              const msg = await readMessage(res)
              throw new Error(`upload failed ${res.status}: ${msg}`)
            }
            const newOffset = Number(res.headers.get('Upload-Offset') || offset + chunk.size)
            offset = newOffset
            task.uploaded = offset
            const now = Date.now()
            const dt = (now - lastTick.time) / 1000
            const db = offset - lastTick.bytes
            if (dt > 0) {
              task.speedBps = db / dt
            }
            lastTick = { time: now, bytes: offset }
            task.progress = Math.min(100, Math.round((offset / file.size) * 100))
            this.uploads = [...this.uploads]
          }
        }

        if (e2eeEnabled && task.e2ee?.enabled) {
          if (!task.location) throw new Error('missing upload location')
          const pkg = parsePackage(task.e2ee.packageJson)
          const metaBlobB64 = base64.encode(utf8.toBytes(pkg.meta))
          const wrappedKeyBlobB64 = base64.encode(utf8.toBytes(JSON.stringify(pkg.keys)))
          const serverFileId = (() => {
            try {
              const u = new URL(task.location)
              const parts = u.pathname.split('/').filter(Boolean)
              return parts[parts.length - 1] || ''
            } catch {
              const cleaned = String(task.location).split(/[?#]/)[0]
              const parts = cleaned.split(/[\\/]/).filter(Boolean)
              return parts[parts.length - 1] || ''
            }
          })()
          if (!serverFileId) throw new Error('missing server fileId')
          await e2eeStorageApiV1.meta.set(auth.accessToken, serverFileId, metaBlobB64)
          await e2eeStorageApiV1.key.set(auth.accessToken, serverFileId, wrappedKeyBlobB64)
        }

        task.status = 'done'
        task.progress = 100
        task.finishedAt = Date.now()
        this.clearTusSession(task)
        this.archiveUpload(task)
        await this.fetchFolder(this.currentFolder === 'root' ? undefined : this.currentFolder)
        const created = this.items.find(i =>
          i.name === file.name &&
          i.size === file.size &&
          (i.parent || 'root') === (this.currentFolder || 'root')
        )
        this.setLastCreated(created)
        this.lastUploadRefreshAt = Date.now()
        this.lastUploadRefreshFolder = this.currentFolder || 'root'
      } catch (e) {
        if (controller.signal.aborted) {
          if (task.status !== 'canceled') task.status = 'paused'
        } else if (task.status !== 'canceled') {
          task.status = 'error'
          task.errorMessage = e instanceof Error ? e.message : String(e)
          console.error('tus upload error', e)
        }
      } finally {
        // ensure UI reacts to final state (done / error / canceled)
        this.uploads = [...this.uploads]
      }
    },

    // 来自 WS 的文件变更（如 uploadCompleted）
    async handleUploadCompleted(payload: { file?: any, quota?: { total?: number, used?: number } }) {
      const driveItem = payload.file ? mapItem(payload.file, this.currentFolder || 'root') : null
      if (driveItem) {
        this.setLastCreated(driveItem)
        // 更新容量与用量
        if (payload.quota?.total !== undefined) this.capacityBytes = payload.quota.total
        if (payload.quota?.used !== undefined) this.remoteUsed = payload.quota.used

        const parentId = driveItem.parent || 'root'
        const isCurrent =
          (this.currentFolder === 'root' && (parentId === 'root' || !parentId)) ||
          this.currentFolder === parentId

        // 如果有同名任务，标记完成但不自动移除，留给用户手动关闭
        const task = this.uploads.find(t => t.name === driveItem.name)
        if (task) {
          task.status = 'done'
          task.progress = 100
          task.uploaded = task.total
          task.speedBps = 0
          task.controller = undefined
          task.location = null
          this.clearTusSession(task)
          this.archiveUpload(task)
          this.uploads = [...this.uploads]
        }

        if (isCurrent && driveItem.space !== 'trash') {
          const now = Date.now()
          const existing = this.items.find(i => i.id === driveItem.id)
          const needsRefresh = !existing ||
            existing.modified !== driveItem.modified ||
            existing.size !== driveItem.size ||
            existing.name !== driveItem.name
          const recentlyRefreshed =
            this.lastUploadRefreshAt &&
            this.lastUploadRefreshFolder === (this.currentFolder || 'root') &&
            (now - this.lastUploadRefreshAt < 500)
          if (!recentlyRefreshed || needsRefresh) {
            await this.fetchFolder(this.currentFolder === 'root' ? undefined : this.currentFolder)
          }
          return
        }

        if (driveItem.space === 'trash') {
          const idx = this.trashItems.findIndex(i => i.id === driveItem.id)
          if (idx !== -1) this.trashItems[idx] = driveItem
          else this.trashItems.unshift(driveItem)
          this.items = this.items.filter(i => i.id !== driveItem.id)
          this.favoriteItems = this.favoriteItems.filter(i => i.id !== driveItem.id)
          this.favorites.delete(driveItem.id)
        } else {
          const idx = this.items.findIndex(i => i.id === driveItem.id)
          if (idx !== -1) this.items[idx] = driveItem
          else this.items.unshift(driveItem)
          this.trashItems = this.trashItems.filter(i => i.id !== driveItem.id)
          if (this.favorites.has(driveItem.id)) {
            const existingIdx = this.favoriteItems.findIndex(i => i.id === driveItem.id)
            if (existingIdx !== -1) this.favoriteItems[existingIdx] = driveItem
            else this.favoriteItems.unshift(driveItem)
          }
        }
      } else {
        if (payload.quota?.total !== undefined) this.capacityBytes = payload.quota.total
        if (payload.quota?.used !== undefined) this.remoteUsed = payload.quota.used
      }
    }
  }
})
