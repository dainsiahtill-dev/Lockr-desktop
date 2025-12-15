import { api, getBaseURL } from './api'

// ---------------- Auth ----------------
export const authApi = {
  register: (body: { email: string, username?: string, password: string }) =>
    api('/auth/register', { method: 'POST', body }),
  login: (body: { emailOrUsername: string, password: string, totpCode?: string }) =>
    api<{ accessToken: string, refreshToken: string }>('/auth/login', { method: 'POST', body }),
  loginEmail: (body: { email: string, code: string }) =>
    api<{ accessToken: string, refreshToken: string }>('/auth/login/email', { method: 'POST', body }),
  sendEmailCode: (body: { email: string, purpose: 'login' | 'reset' }) =>
    api('/auth/email/send-code', { method: 'POST', body }),
  resetPassword: (body: { email: string, code: string, newPassword: string }) =>
    api('/auth/password/reset', { method: 'POST', body }),
  refresh: (refreshToken: string) =>
    api<{ accessToken: string, refreshToken: string }>('/auth/refresh', { method: 'POST', body: { refreshToken } }),
  logout: (refreshToken: string) =>
    api('/auth/logout', { method: 'POST', body: { refreshToken } }),
  revokeOtherSessions: (token: string) =>
    api('/auth/revoke-other-sessions', { method: 'POST', token }),
  totpSetup: (token: string) => api('/auth/totp/setup', { method: 'POST', token }),
  totpEnable: (token: string, body: { token: string }) => api('/auth/totp/enable', { method: 'POST', token, body }),
  totpDisable: (token: string, body: { token: string }) => api('/auth/totp/disable', { method: 'POST', token, body }),
  oauth: (body: { provider: string, providerId: string, email?: string }) =>
    api<{ accessToken: string, refreshToken: string }>('/auth/oauth', { method: 'POST', body }),
}

// ---------------- Users ----------------
export const userApi = {
  me: (token: string) => api('/users/me', { token }),
  updateMe: (token: string, body: { nickname?: string, avatarUrl?: string, phone?: string }) =>
    api('/users/me', { method: 'PATCH', token, body }),
  list: (token: string) => api('/users', { token }), // admin
  lookup: (token: string, params: { email?: string, phone?: string, username?: string }) => {
    const qs = new URLSearchParams()
    if (params.email) qs.append('email', params.email)
    if (params.phone) qs.append('phone', params.phone)
    if (params.username) qs.append('username', params.username)
    return api(`/users/lookup?${qs.toString()}`, { token })
  },
  // 兼容旧调用，转到 lookup
  search: (token: string, q: string) => {
    const payload: { email?: string, phone?: string, username?: string } = {}
    if (q.includes('@')) payload.email = q
    else if (/^[+]?[\d-]{5,}$/.test(q)) payload.phone = q.replace(/-/g, '')
    else payload.username = q
    return userApi.lookup(token, payload)
  }
}

// ---------------- Files ----------------
type EncryptionPayload = {
  encrypted: boolean
  algo?: string
  iv?: string
  keyPackages?: any
  filenameEnc?: string
  contentHashEnc?: string
}

export const filesApi = {
  list: (token: string, parentId?: string) =>
    api(`/files${parentId ? `?parentId=${parentId}` : ''}`, { token }),
  folders: {
    list: (token: string, parentId?: string | null) =>
      api(`/files/folders${parentId ? `?parentId=${parentId}` : ''}`, { token }),
    batch: (token: string, ids: string[]) =>
      api('/files/folders/batch', { method: 'POST', token, body: { ids } }),
    resolve: (token: string, path: string) =>
      api(`/files/folders/resolve?path=${encodeURIComponent(path)}`, { token }),
    favorites: (token: string) => api('/files/folders/favorites', { token }),
    root: (token: string) => api('/files/folders/root', { token })
  },
  createFolder: (token: string, body: { name: string, parentId?: string }) =>
    api('/files/folders', { method: 'POST', token, body }),
  favorites: {
    list: (token: string) => api('/files/favorites', { token }),
    add: (token: string, fileId: string) => api('/files/favorites', { method: 'POST', token, body: { fileId } }),
    remove: (token: string, fileId: string) => api(`/files/favorites/${fileId}`, { method: 'DELETE', token })
  },
  instant: (token: string, body: { name: string, hash: string, size: number, mimeType?: string, parentId?: string, encryption?: EncryptionPayload }) =>
    api('/files/instant', { method: 'POST', token, body }),
  rename: (token: string, body: { fileId: string, newName: string }) =>
    api('/files/rename', { method: 'PATCH', token, body }),
  move: (token: string, body: { fileId: string, newParentId?: string | null }) =>
    api('/files/move', { method: 'PATCH', token, body }),
  deleteToTrash: (token: string, id: string) =>
    api(`/files/${id}`, { method: 'DELETE', token }),
  trashList: (token: string) =>
    api('/files/trash', { token }),
  restore: (token: string, id: string) =>
    api(`/files/trash/${id}/restore`, { method: 'POST', token }),
  purge: (token: string, id: string) =>
    api(`/files/trash/${id}`, { method: 'DELETE', token }),
  emptyTrash: (token: string) =>
    api('/files/trash', { method: 'DELETE', token }),
  deleteTasks: (token: string) =>
    api('/files/delete-tasks', { token }),
  retryDeleteTask: (token: string, id: string) =>
    api(`/files/delete-tasks/${id}/retry`, { method: 'POST', token }),
  preview: (
    token: string,
    id: string,
    opts: { range?: string, method?: 'GET' | 'HEAD', signal?: AbortSignal } = {}
  ) =>
    fetch(`${getBaseURL()}/files/${id}/preview`, {
      method: opts.method || 'GET',
      signal: opts.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.range ? { Range: opts.range } : {})
      }
    }),
  download: (token: string, id: string) =>
    fetch(`${getBaseURL()}/files/${id}/download`, { headers: { Authorization: `Bearer ${token}` } }),
  downloadZip: (token: string, ids: string[]) =>
    fetch(`${getBaseURL()}/files/download/zip`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    }),
}

// ---------------- E2EE Storage Backend (v1) ----------------
export type E2EEStorageListItemV1 = {
  fileId: string
  size: number
  createdAt: number
}

export const e2eeStorageApiV1 = {
  list: (token: string) =>
    api<E2EEStorageListItemV1[]>('/files/list', { token }),
  download: (token: string, fileId: string) =>
    fetch(`${getBaseURL()}/files/${fileId}/download`, { headers: { Authorization: `Bearer ${token}` } }),
  meta: {
    get: (token: string, fileId: string) =>
      api<{ metaBlob: string }>(`/files/${fileId}/meta`, { token }),
    set: (token: string, fileId: string, metaBlob: string) =>
      api(`/files/${fileId}/meta`, { method: 'POST', token, body: { metaBlob } }),
    delete: (token: string, fileId: string) =>
      api(`/files/${fileId}/meta`, { method: 'DELETE', token }),
  },
  key: {
    get: (token: string, fileId: string) =>
      api<{ wrappedKeyBlob: string }>(`/files/${fileId}/key`, { token }),
    set: (token: string, fileId: string, wrappedKeyBlob: string) =>
      api(`/files/${fileId}/key`, { method: 'POST', token, body: { wrappedKeyBlob } }),
    delete: (token: string, fileId: string) =>
      api(`/files/${fileId}/key`, { method: 'DELETE', token }),
  },
  tus: {
    options: () =>
      fetch(`${getBaseURL()}/files/upload`, {
        method: 'OPTIONS',
        headers: { 'Tus-Resumable': '1.0.0' }
      }),
    create: (token: string, opts: { length: number, metadata?: string }) =>
      fetch(`${getBaseURL()}/files/upload`, {
        method: 'POST',
        headers: {
          'Tus-Resumable': '1.0.0',
          'Upload-Length': String(opts.length),
          ...(opts.metadata ? { 'Upload-Metadata': opts.metadata } : {}),
          'Authorization': `Bearer ${token}`
        }
      }),
    head: (token: string, url: string) =>
      fetch(url, {
        method: 'HEAD',
        headers: { 'Tus-Resumable': '1.0.0', Authorization: `Bearer ${token}` }
      }),
    patch: (token: string, url: string, offset: number, chunk: Blob, signal?: AbortSignal) =>
      fetch(url, {
        method: 'PATCH',
        signal,
        headers: {
          'Tus-Resumable': '1.0.0',
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': String(offset),
          'Authorization': `Bearer ${token}`
        },
        body: chunk
      }),
  }
}

// ---------------- Tus upload helpers ----------------
export const tusApi = {
  create: (token: string, opts: { length: number, metadata: string }) =>
    fetch(`${getBaseURL()}/files/tus`, {
      method: 'POST',
      headers: {
        'Tus-Resumable': '1.0.0',
        'Upload-Length': String(opts.length),
        'Upload-Metadata': opts.metadata,
        'Authorization': `Bearer ${token}`
      }
    }),
  head: (token: string, url: string) =>
    fetch(url, {
      method: 'HEAD',
      headers: { 'Tus-Resumable': '1.0.0', Authorization: `Bearer ${token}` }
    }),
  patch: (token: string, url: string, offset: number, chunk: Blob, signal?: AbortSignal) =>
    fetch(url, {
      method: 'PATCH',
      signal,
      headers: {
        'Tus-Resumable': '1.0.0',
        'Content-Type': 'application/offset+octet-stream',
        'Upload-Offset': String(offset),
        'Authorization': `Bearer ${token}`
      },
      body: chunk
    }),
}

// ---------------- Shares ----------------
export const shareApi = {
  create: (token: string, body: { fileIds: string[], access: 'view' | 'download' | 'edit', visibility?: 'link' | 'internal', allowReshare?: boolean, password?: string, expiresAt?: string, members?: { userId?: string, role?: string, permission?: 'view' | 'edit' | 'upload' }[] }) =>
    api('/shares', { method: 'POST', token, body }),
  list: (token: string) => api('/shares', { token }),
  detail: (token: string, id: string) => api(`/shares/${id}`, { token }),
  revoke: (token: string, id: string) => api(`/shares/${id}`, { method: 'DELETE', token }),
  resolve: (id: string, password?: string, token?: string) =>
    api(`/shares/${id}/resolve`, {
      method: 'POST',
      token,
      body: password ? { password } : {},
      headers: password ? {} : undefined
    }),
  logs: (token: string, id: string) => api(`/shares/${id}/logs`, { token }),
  downloadFile: (id: string, fileId: string, password?: string, token?: string) =>
    fetch(`${getBaseURL()}/shares/${id}/download/${fileId}`, {
      headers: {
        ...(password ? { 'X-Share-Password': password } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    }),
}

// ---------------- Offline downloads ----------------
export const offlineApi = {
  createTask: (token: string, body: { url: string, parentId?: string, fileName?: string }) =>
    api('/offline-downloads', { method: 'POST', token, body }),
  listTasks: (token: string) => api('/offline-downloads', { token }),
  saveTask: (token: string, id: string, parentId?: string | null) =>
    api(`/offline-downloads/${id}/save`, { method: 'POST', token, body: { parentId: parentId ?? null } }),
  deleteTask: (token: string, id: string) =>
    api(`/offline-downloads/${id}`, { method: 'DELETE', token }),
}

// ---------------- Admin ----------------
export const adminApi = {
  listUsers: (token: string) => api('/admin/users', { token }),
  setQuota: (token: string, id: string, totalBytes: number) =>
    api(`/admin/users/${id}/quota`, { method: 'PATCH', token, body: { totalBytes } }),
  setStatus: (token: string, id: string, status: 'active' | 'disabled') =>
    api(`/admin/users/${id}/status`, { method: 'PATCH', token, body: { status } }),
  storageStats: (token: string) => api('/admin/storage', { token }),
}

// ---------------- Misc ----------------
export const miscApi = {
  health: () => api('/health'),
  root: () => api('/'),
  meta: () => api('/meta'),
}
