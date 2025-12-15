import type { AppWindowAPI, ClipboardAPI, DownloadAPI, ExternalAPI, NotifyAPI, PlatformAPI } from './web'
import { webDownloadAPI, webNotifyAPI, webExternalAPI, webClipboardAPI } from './web'

// Electron 渲染进程的封装：安全访问 preload 暴露的 API
const api = (window as any).electronAPI

export const electronWindowAPI: AppWindowAPI = {
  minimize: () => api?.minimize?.(),
  maximize: () => api?.maximize?.(),
  close: () => api?.close?.(),
  isMaximized: () => api?.isMaximized?.() ?? Promise.resolve(false),
  onMaximized: (cb: () => void) => api?.onMaximized?.(cb),
  onRestored: (cb: () => void) => api?.onRestored?.(cb)
}

export const electronClipboardAPI: ClipboardAPI = {
  readText: () => api?.readClipboardText?.() ?? webClipboardAPI.readText(),
  writeText: (text: string) => api?.writeClipboardText?.(text || '') ?? webClipboardAPI.writeText(text)
}

export const electronExternalAPI: ExternalAPI = {
  openExternal: (url: string) => (api?.openExternal?.(url), webExternalAPI.openExternal(url))
}

export const electronDownloadAPI: DownloadAPI = {
  saveFile: (blob: Blob, filename: string) => api?.saveFile?.(blob, filename) ?? webDownloadAPI.saveFile(blob, filename),
  dragDownload: (dt, url, filename, mime) => {
    // 先设置 DataTransfer，避免 IPC 异步导致拖拽失效
    webDownloadAPI.dragDownload(dt, url, filename, mime)
    if (api?.dragDownload) {
      api.dragDownload(dt, url, filename, mime)
    }
  }
}

export const electronNotifyAPI: NotifyAPI = {
  notify: (title: string, body?: string) => {
    if (api?.notify) api.notify(title, body)
    else webNotifyAPI.notify(title, body)
  }
}

export const electronPlatform: PlatformAPI = {
  window: electronWindowAPI,
  clipboard: electronClipboardAPI,
  external: electronExternalAPI,
  download: electronDownloadAPI,
  notify: electronNotifyAPI
}
