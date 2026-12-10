import { contextBridge, ipcRenderer } from 'electron'
import type { MapDataPayload, PointInfo } from '../shared/mapTypes'
import type { CharacterDataPayload } from '../shared/characterTypes'

const api = {
  getMapData: (lang: string, forceRefresh = false, mapId?: number): Promise<MapDataPayload> =>
    ipcRenderer.invoke('map:getData', lang, forceRefresh, mapId),
  getCharacterData: (forceRefresh = false): Promise<CharacterDataPayload> =>
    ipcRenderer.invoke('characters:getData', forceRefresh),
  getPointInfo: (pointId: number, lang: string, mapId?: number): Promise<PointInfo> =>
    ipcRenderer.invoke('map:getPointInfo', pointId, lang, mapId),
  /** Electron has no window-level mini mode: the renderer just switches to its compact layout. */
  setMinimapMode: (enabled: boolean): void => void enabled,
  onMinimapChange: (callback: (enabled: boolean) => void): (() => void) => {
    void callback
    return () => {}
  },
  /** Tauri only (Alt+M is a global shortcut there); Electron uses the rail button. */
  onMinimapRequest: (callback: () => void): (() => void) => {
    void callback
    return () => {}
  },
  getCollected: (): Promise<number[]> => ipcRenderer.invoke('collected:getAll'),
  toggleCollected: (pointId: number): Promise<number[]> =>
    ipcRenderer.invoke('collected:toggle', pointId),
  resetLabels: (labelIds: number[], lang: string, mapId?: number): Promise<number[]> =>
    ipcRenderer.invoke('collected:resetLabels', labelIds, lang, mapId),
  getTileOverrides: (mapId: number): Promise<Record<string, string>> =>
    ipcRenderer.invoke('tiles:getOverrides', mapId),
  getTileOverridesDir: (mapId: number): Promise<string> =>
    ipcRenderer.invoke('tiles:getOverridesDir', mapId),
  openTileOverridesDir: (mapId: number): Promise<void> =>
    ipcRenderer.invoke('tiles:openOverridesDir', mapId),
  toggleOverlayInteractive: (): void => ipcRenderer.send('overlay:toggleInteractive'),
  minimizeWindow: (): void => ipcRenderer.send('window:minimize'),
  closeWindow: (): void => ipcRenderer.send('window:close'),
  onFocusChange: (callback: (interactive: boolean) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, interactive: boolean): void =>
      callback(interactive)
    ipcRenderer.on('overlay:focus-change', listener)
    return () => ipcRenderer.removeListener('overlay:focus-change', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
