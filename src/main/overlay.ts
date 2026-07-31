import { BrowserWindow, globalShortcut, screen } from 'electron'
import { windowStore, type WindowBounds } from './store'

const TARGET_WINDOW_TITLE = 'Genshin Impact'

/**
 * electron-overlay-window ships prebuilt native bindings for Windows/Linux only.
 * On macOS (or if the optional dependency failed to install) we fall back to a
 * plain, manually movable/resizable window so the map UI stays testable.
 */
async function loadOverlayController(): Promise<typeof import('electron-overlay-window') | null> {
  if (process.platform !== 'win32' && process.platform !== 'linux') return null
  try {
    return await import('electron-overlay-window')
  } catch {
    return null
  }
}

export interface OverlaySession {
  window: BrowserWindow
  toggleInteractive: () => void
}

const SAVE_BOUNDS_DEBOUNCE_MS = 500

/** Saved bounds are only meaningful if they still land on a currently-connected display. */
function getValidSavedBounds(): WindowBounds | null {
  const bounds = windowStore.get('bounds')
  if (!bounds) return null
  const fitsSomeDisplay = screen.getAllDisplays().some((display) => {
    const area = display.workArea
    return (
      bounds.x < area.x + area.width &&
      bounds.x + bounds.width > area.x &&
      bounds.y < area.y + area.height &&
      bounds.y + bounds.height > area.y
    )
  })
  return fitsSomeDisplay ? bounds : null
}

export async function createOverlayWindow(preloadPath: string): Promise<OverlaySession> {
  const controller = await loadOverlayController()
  // The native overlay controller (Windows/Linux) dictates its own bounds to
  // match the attached game window — only the manual fallback (macOS, dev)
  // has bounds worth remembering between launches.
  const savedBounds = controller === null ? getValidSavedBounds() : null

  const window = new BrowserWindow({
    width: savedBounds?.width ?? 1280,
    height: savedBounds?.height ?? 800,
    x: savedBounds?.x,
    y: savedBounds?.y,
    show: false,
    // Always frameless: the floating-panel UI has no room for a native
    // titlebar, and on macOS a transparent window doesn't reliably draw
    // native traffic lights anyway. Close/minimize are custom in-app buttons
    // (see ipc.ts 'window:close'/'window:minimize') instead.
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: controller !== null,
    resizable: controller === null,
    movable: controller === null,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      ...(controller?.OVERLAY_WINDOW_OPTS.webPreferences ?? {})
    },
    ...(controller ? controller.OVERLAY_WINDOW_OPTS : {})
  })

  if (controller === null) {
    let saveTimeout: ReturnType<typeof setTimeout> | null = null
    const scheduleSaveBounds = (): void => {
      if (saveTimeout) clearTimeout(saveTimeout)
      saveTimeout = setTimeout(() => {
        windowStore.set('bounds', window.getBounds())
      }, SAVE_BOUNDS_DEBOUNCE_MS)
    }
    window.on('resize', scheduleSaveBounds)
    window.on('move', scheduleSaveBounds)
  }

  let isInteractive = true

  function toggleInteractive(): void {
    if (!controller) {
      // No native attach available: just flip focusability/click-through manually.
      isInteractive = !isInteractive
      window.setIgnoreMouseEvents(!isInteractive, { forward: true })
      window.webContents.send('overlay:focus-change', isInteractive)
      return
    }
    if (isInteractive) {
      isInteractive = false
      controller.OverlayController.focusTarget()
    } else {
      isInteractive = true
      controller.OverlayController.activateOverlay()
    }
    window.webContents.send('overlay:focus-change', isInteractive)
  }

  globalShortcut.register('Alt+G', toggleInteractive)

  window.once('ready-to-show', () => {
    window.show()
    // Re-apply explicitly after show(): on macOS the constructor's initial x
    // sometimes gets silently overridden by the WindowServer's own placement
    // once the window actually appears, while width/height/y stick fine. A
    // same-tick re-apply doesn't survive it either, so defer one macrotask —
    // and set position via setPosition specifically, not setBounds, since
    // that's the one that actually sticks for x on this WindowServer quirk.
    if (savedBounds) {
      setTimeout(() => {
        window.setSize(savedBounds.width, savedBounds.height)
        window.setPosition(savedBounds.x, savedBounds.y)
      }, 0)
    }
    if (controller) {
      controller.OverlayController.attachByTitle(window, TARGET_WINDOW_TITLE, {
        hasTitleBarOnMac: true
      })
    }
  })

  return { window, toggleInteractive }
}
