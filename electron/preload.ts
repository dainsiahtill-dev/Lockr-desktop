// electron/preload.ts
import { contextBridge, ipcRenderer, webUtils, clipboard, shell } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  // 窗口控制
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  onMaximized: (cb: () => void) => ipcRenderer.on('window-maximized', cb),
  onRestored: (cb: () => void) => ipcRenderer.on('window-restored', cb),

  // 本地文件读写（如需）
  fsStat: (path: string) => ipcRenderer.invoke('fs-stat', path),
  readDir: (path?: string) => ipcRenderer.invoke('fs-read-dir', path),
  fsRename: (payload: { oldPath: string, newPath: string }) => ipcRenderer.invoke('fs-rename', payload),
  fsCreateDir: (payload: { path: string }) => ipcRenderer.invoke('fs-create-dir', payload),
  fsDelete: (payload: { path: string }) => ipcRenderer.invoke('fs-delete', payload),
  
  // Utils
  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  // Platform bridge for renderer (clipboard / external / basic notify)
  readClipboardText: () => clipboard.readText(),
  writeClipboardText: (text: string) => clipboard.writeText(text || ''),
  openExternal: (url: string) => shell.openExternal(url),
  notify: (title: string, body?: string) => new Notification(title, { body }),
  saveFile: async (blob: Blob, filename: string) => {
    const buffer = Buffer.from(await blob.arrayBuffer())
    return ipcRenderer.invoke('download-save-file', { buffer, filename })
  },
  dragDownload: (_dt: DataTransfer | null, url: string, filename: string, mime?: string) =>
    ipcRenderer.invoke('download-drag', { url, filename, mime })
})
