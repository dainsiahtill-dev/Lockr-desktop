import { electronPlatform } from './electron'
import { webPlatform, type PlatformAPI, type AppWindowAPI, type DownloadAPI } from './web'

const isElectron = typeof window !== 'undefined' && !!(window as any).electronAPI

export const platform: PlatformAPI = isElectron ? electronPlatform : webPlatform
export const appWindow: AppWindowAPI = platform.window
export const platformDownload: DownloadAPI = platform.download

export type { PlatformAPI, AppWindowAPI, DownloadAPI }
