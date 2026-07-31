import { app, BrowserWindow, globalShortcut } from 'electron'
import { join } from 'path'
import { createOverlayWindow } from './overlay'
import { registerIpcHandlers } from './ipc'

// electron-overlay-window requires this on Windows/Linux — but that native
// controller is never loaded on macOS (overlay.ts's loadOverlayController
// bails out to the plain-window fallback there), so disabling GPU compositing
// on mac was pure waste: it forced the whole app — map tiles, marker
// transforms, blurred panel shadows, everything — onto the software rasterizer
// instead of the GPU, for no benefit. That's a real, direct hit to pan/scroll
// frame rate. Scoped to just the platforms that actually need it.
// https://github.com/electron/electron/issues/25153
if (process.platform === 'win32' || process.platform === 'linux') {
  app.disableHardwareAcceleration()
}

const isDev = !app.isPackaged

async function bootstrap(): Promise<void> {
  const preloadPath = join(__dirname, '../preload/index.js')
  const overlay = await createOverlayWindow(preloadPath)

  if (isDev) {
    overlay.window.webContents.on('console-message', (_e, _level, message) =>
      console.log('[renderer]', message)
    )
    overlay.window.webContents.on('did-fail-load', (_e, code, desc) =>
      console.log('[renderer] did-fail-load', code, desc)
    )
  }

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    await overlay.window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    await overlay.window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  registerIpcHandlers(overlay)
}

app.whenReady().then(() => {
  bootstrap()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) bootstrap()
  })
})

app.on('window-all-closed', () => {
  globalShortcut.unregisterAll()
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})
