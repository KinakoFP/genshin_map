// Under Tauri there is no Electron preload, so install the same `window.api`
// surface on top of Tauri commands/events (see src-tauri/src/main.rs). Under
// Electron `window.api` already exists and this is a no-op.
interface TauriGlobal {
  core: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> }
  event: { listen: (name: string, cb: (e: { payload: unknown }) => void) => Promise<() => void> }
  window: { getCurrentWindow: () => { startDragging: () => Promise<void> } }
}

export function installTauriApi(): void {
  const tauri = (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__
  if (window.api || !tauri) return

  // Rust commands reject with a plain string; the UI reads `err.message`.
  const call = <T>(cmd: string, args?: Record<string, unknown>): Promise<T> =>
    tauri.core.invoke(cmd, args).then(
      (v) => v as T,
      (e) => Promise.reject(new Error(String(e)))
    )

  const api: Window['api'] = {
    getMapData: (lang, forceRefresh = false, mapId) => call('get_map_data', { lang, forceRefresh, mapId }),
    getCharacterData: (forceRefresh = false) => call('get_character_data', { forceRefresh }),
    getPointInfo: (pointId, lang, mapId) => call('get_point_info', { pointId, lang, mapId }),
    setMinimapMode: (enabled) => void call('set_minimap_mode', { enabled }),
    onMinimapChange: (callback) => {
      const unlisten = tauri.event.listen('minimap-change', (e) => callback(e.payload as boolean))
      return () => void unlisten.then((fn) => fn())
    },
    onMinimapRequest: (callback) => {
      const unlisten = tauri.event.listen('minimap-request', () => callback())
      return () => void unlisten.then((fn) => fn())
    },
    getCollected: () => call('get_collected'),
    toggleCollected: (pointId) => call('toggle_collected', { pointId }),
    resetLabels: (labelIds, lang, mapId) => call('reset_labels', { labelIds, lang, mapId }),
    getTileOverrides: (mapId) => call('get_tile_overrides', { mapId }),
    getTileOverridesDir: (mapId) => call('get_tile_overrides_dir', { mapId }),
    openTileOverridesDir: (mapId) => call('open_tile_overrides_dir', { mapId }),
    toggleOverlayInteractive: () => void call('toggle_overlay_interactive'),
    minimizeWindow: () => void call('minimize_window'),
    closeWindow: () => void call('close_window'),
    onFocusChange: (callback) => {
      const unlisten = tauri.event.listen('overlay-focus-change', (e) => callback(e.payload as boolean))
      return () => void unlisten.then((fn) => fn())
    }
  }
  window.api = api

  // Electron's CSS `-webkit-app-region: drag` has no Tauri equivalent: start a
  // native window drag when the empty top band (.app-drag-region) is grabbed.
  document.addEventListener('mousedown', (e) => {
    if (e.button === 0 && (e.target as HTMLElement | null)?.closest('.app-drag-region')) {
      void tauri.window.getCurrentWindow().startDragging()
    }
  })
}
