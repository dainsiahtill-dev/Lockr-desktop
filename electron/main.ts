// electron/main.ts
import { app, BrowserWindow, ipcMain, dialog, nativeImage } from 'electron';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import * as fs from 'fs'; // ✅ 必须引入 fs 模块用于读取文件
import * as path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import https from 'https'
import http from 'http'
const execAsync = promisify(exec);

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const windowSize = { width: 1200, height: 800 }
let mainWindow: BrowserWindow | null = null
let deeplinkUrl = ''

const DEEPLINK_SCHEMES = ['lockr', 'aurora'] as const
const isDeepLink = (val: string | undefined) => {
    if (!val) return false
    const lower = val.toLowerCase()
    return DEEPLINK_SCHEMES.some(scheme => lower.startsWith(`${scheme}://`))
}

const sendDeepLinkToRenderer = (url: string) => {
    deeplinkUrl = url
    if (mainWindow?.webContents) {
        mainWindow.webContents.send('deep-link', url)
    }
}

const registerProtocol = () => {
    try {
        app.setAppUserModelId('com.titan.aurora')
        app.setName('Lockr')
        // 清理开发环境遗留的 Electron 关联，避免提示显示 Electron
        app.removeAsDefaultProtocolClient('aurora')
        app.removeAsDefaultProtocolClient('lockr')
        // 仅在打包后的应用注册协议，开发模式不再写注册表
        if (!process.defaultApp) {
            app.setAsDefaultProtocolClient('aurora')
            app.setAsDefaultProtocolClient('lockr')
        }
    } catch (e) {
        console.warn('register protocol failed', e)
    }
}

const createWindow = () => {
    mainWindow = new BrowserWindow({
        width: windowSize.width,
        height: windowSize.height,
        titleBarStyle: 'hidden',
        backgroundColor: '#030712',
        webPreferences: {
            preload: join(__dirname, '../preload/preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false
        },
        show: false,
        icon: join(__dirname, '../../src/assets/icon.png'),
        title: 'Lockr',
    });

    mainWindow.once('ready-to-show', () => {
        mainWindow?.show()
    })

    // Mirror maximize/restore state to renderer for window controls
    mainWindow.on('maximize', () => mainWindow?.webContents.send('window-maximized'))
    mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window-restored'))

    // 窗口控制
    ipcMain.handle('window-is-maximized', () => mainWindow?.isMaximized())
    ipcMain.on('window-minimize', () => mainWindow?.minimize())
    ipcMain.on('window-maximize', () => {
        if (mainWindow) {
            if (mainWindow.isMaximized()) {
                mainWindow.unmaximize()
            } else {
                mainWindow.maximize()
            }
        }
    })
    ipcMain.on('window-close', () => mainWindow?.close())

    if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        mainWindow.webContents.openDevTools();
    } else {
        mainWindow.loadFile(join(__dirname, '../../dist/index.html'));
    }
};

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
    app.quit()
} else {
    app.on('second-instance', (_event, argv) => {
        const urlArg = argv.find(arg => isDeepLink(arg))
        if (urlArg) sendDeepLinkToRenderer(urlArg)
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore()
            mainWindow.focus()
        }
    })

    app.whenReady().then(() => {
        registerProtocol()
        createWindow();
        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                createWindow();
            }
        });

        const initialUrl = process.argv.find(arg => isDeepLink(arg))
        if (initialUrl) sendDeepLinkToRenderer(initialUrl)
    });

    app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('open-url', (event, url) => {
    event.preventDefault()
    if (isDeepLink(url)) sendDeepLinkToRenderer(url)
})

ipcMain.handle('get-deep-link', () => deeplinkUrl)
}

// ==========================================
//  IPC 路由 (核心功能实现)
// ==========================================

// --- 本地文件操作 ---
ipcMain.handle('fs-stat', async (_event, filePath: string) => {
  try {
    const stat = await fs.promises.stat(filePath);
    return {
      isDirectory: stat.isDirectory(),
      isFile: stat.isFile(),
      size: stat.size,
      modified: stat.mtimeMs
    };
  } catch (error: any) {
    return { error: error.message };
  }
});

ipcMain.handle('fs-read-dir', async (_event, dirPath?: string) => {
  try {
    if (dirPath === 'This PC') {
      if (process.platform === 'win32') {
        try {
          // Use PowerShell to list drives (more robust than wmic)
          const { stdout } = await execAsync('powershell -NoProfile -Command "[System.IO.DriveInfo]::GetDrives() | Select-Object -ExpandProperty Name"');
          const drives = stdout.split(/\r?\n/)
            .map(line => line.trim())
            .filter(value => /^[A-Za-z]:\\?$/.test(value))
            .map(value => value.replace(/\\$/, '')); // Ensure "C:" format
          
          return {
            path: 'This PC',
            entries: drives.map(drive => ({
              name: drive,
              type: 'dir',
              size: '-',
              modified: 0,
              badge: 'Drive'
            }))
          }
        } catch (e) {
          console.error('Failed to list drives', e);
          return { path: 'This PC', entries: [], error: 'Failed to list drives' }
        }
      }
    }

    const target = dirPath && dirPath.trim() ? dirPath : process.cwd();
    const resolved = path.resolve(target);
    const entries = await fs.promises.readdir(resolved, { withFileTypes: true });

    const payload = await Promise.all(entries.map(async (entry) => {
      const full = path.join(resolved, entry.name);
      const stat = await fs.promises.stat(full).catch(() => null);
      return {
        name: entry.name,
        type: (stat && stat.isDirectory()) ? 'dir' : 'file',
        size: stat ? (entry.isDirectory() ? '-' : stat.size) : '-',
        modified: stat ? stat.mtimeMs : 0,
        permissions: stat ? stat.mode : 0
      }
    }));

    return {
      path: resolved,
      entries: payload
    }
  } catch (error: any) {
    console.error('fs-read-dir error:', error);
    return { path: dirPath || '', entries: [], error: error.message }
  }
})

// Local Rename
ipcMain.handle('fs-rename', async (_event, payload: { oldPath: string, newPath: string }) => {
  try {
    await fs.promises.rename(payload.oldPath, payload.newPath);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
});

// 12. Local Create Dir
ipcMain.handle('fs-create-dir', async (_event, payload: { path: string }) => {
  try {
    await fs.promises.mkdir(payload.path, { recursive: true });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
});

// 13. Local Delete
ipcMain.handle('fs-delete', async (_event, payload: { path: string }) => {
  try {
    await fs.promises.rm(payload.path, { recursive: true, force: true });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
});

// 14. Download helpers for renderer drag/save
const downloadToFile = (url: string, dest: string) => new Promise<void>((resolve, reject) => {
  const parsed = new URL(url)
  const client = parsed.protocol === 'https:' ? https : http
  const req = client.get(parsed, (res) => {
    if (res.statusCode && res.statusCode >= 400) {
      reject(new Error(`HTTP ${res.statusCode}`))
      return
    }
    const file = fs.createWriteStream(dest)
    res.pipe(file)
    file.on('finish', () => file.close(() => resolve()))
  })
  req.on('error', reject)
})

ipcMain.handle('download-save-file', async (_event, payload: { buffer: Buffer, filename: string }) => {
  const target = path.join(app.getPath('downloads'), payload.filename || `download-${Date.now()}`)
  await fs.promises.writeFile(target, payload.buffer)
  return target
})

ipcMain.handle('download-drag', async (event, payload: { url: string, filename: string, mime?: string }) => {
  const filename = payload.filename || `download-${Date.now()}`
  const tempPath = path.join(app.getPath('temp'), `${Date.now()}-${filename}`)
  await downloadToFile(payload.url, tempPath)
  const icon = nativeImage.createFromPath(tempPath)
  event.sender.startDrag({
    file: tempPath,
    icon: icon.isEmpty() ? nativeImage.createEmpty() : icon,
    title: filename
  })
  return tempPath
})
