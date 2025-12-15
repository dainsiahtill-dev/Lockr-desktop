export type AppWindowAPI = {
  minimize: () => void
  maximize: () => void
  close: () => void
  isMaximized: () => Promise<boolean>
  onMaximized: (cb: () => void) => void
  onRestored: (cb: () => void) => void
}

export type ClipboardAPI = {
  readText: () => Promise<string>
  writeText: (text: string) => Promise<void>
}

export type ExternalAPI = {
  openExternal: (url: string) => void
}

export type DownloadAPI = {
  saveFile: (blob: Blob, filename: string) => Promise<void>
  dragDownload: (dt: DataTransfer | null, url: string, filename: string, mime?: string) => void
}

export type NotifyAPI = {
  notify: (title: string, body?: string) => void
}

export type PlatformAPI = {
  window: AppWindowAPI
  clipboard: ClipboardAPI
  external: ExternalAPI
  download: DownloadAPI
  notify: NotifyAPI
}

// Browser fallback: no-op implementations to keep UI代码安全运行
export const webWindowAPI: AppWindowAPI = {
  minimize: () => {},
  maximize: () => {},
  close: () => {},
  isMaximized: async () => false,
  onMaximized: () => {},
  onRestored: () => {}
}

const downloadViaLink = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export const webClipboardAPI: ClipboardAPI = {
  readText: async () => navigator.clipboard?.readText?.() ?? '',
  writeText: async (text: string) => { await navigator.clipboard?.writeText?.(text || '') }
}

export const webExternalAPI: ExternalAPI = {
  openExternal: (url: string) => window.open(url, '_blank', 'noopener,noreferrer')
}

export const webDownloadAPI: DownloadAPI = {
  saveFile: async (blob: Blob, filename: string) => downloadViaLink(blob, filename),
  dragDownload: (dt: DataTransfer | null, url: string, filename: string, mime = 'application/octet-stream') => {
    if (!dt) return
    try {
      dt.setData('DownloadURL', `${mime}:${filename}:${url}`)
    } catch (_) {}
    dt.setData('text/uri-list', url)
    dt.setData('text/plain', url)
  }
}

export const webNotifyAPI: NotifyAPI = {
  notify: (title: string, body?: string) => {
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, { body })
      } else {
        Notification.requestPermission().then(p => {
          if (p === 'granted') new Notification(title, { body })
        })
      }
    }
  }
}

export const webPlatform: PlatformAPI = {
  window: webWindowAPI,
  clipboard: webClipboardAPI,
  external: webExternalAPI,
  download: webDownloadAPI,
  notify: webNotifyAPI
}
