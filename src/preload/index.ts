import { contextBridge, ipcRenderer } from 'electron'

const api = {
  getMapData: (lang: string, forceRefresh = false, mapId?: number) =>
    ipcRenderer.invoke('map:getData', lang, forceRefresh, mapId),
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
