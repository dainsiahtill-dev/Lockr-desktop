/// <reference types="vite/client" />

interface Window {
  electronAPI: {
    // Window Controls
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
    onMaximized: (callback: (event: any) => void) => void;
    onRestored: (callback: (event: any) => void) => void;

    fsStat: (path: string) => Promise<{ isDirectory: boolean; isFile: boolean; size: number; modified: number } | { error: string }>;
    readDir: (path?: string) => Promise<{
      path: string;
      entries: { name: string; type: 'file' | 'dir'; size: number | string; modified: number }[];
      error?: string;
    }>;
    fsRename: (payload: { oldPath: string; newPath: string }) => Promise<{ success: boolean; error?: string }>;
    fsCreateDir: (payload: { path: string }) => Promise<{ success: boolean; error?: string }>;
    fsDelete: (payload: { path: string }) => Promise<{ success: boolean; error?: string }>;
    getPathForFile: (file: File) => string;

    // Extras exposed for platform abstraction
    readClipboardText?: () => Promise<string>;
    writeClipboardText?: (text: string) => Promise<void> | void;
    openExternal?: (url: string) => void;
    saveFile?: (blob: Blob, filename: string) => Promise<void> | void;
    dragDownload?: (dt: DataTransfer | null, url: string, filename: string, mime?: string) => void;
    notify?: (title: string, body?: string) => void;
  }
}
