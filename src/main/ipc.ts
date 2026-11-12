import { app, ipcMain } from 'electron'
import { fetchAreaLabels, fetchLabelTree, fetchMapInfo, fetchPointList, TEYVAT_MAP_ID } from './hoyolabApi'
import { cacheStore, getCollectedIds, resetCollectedForLabels, toggleCollected } from './store'
import { getTileOverrides, openTileOverridesDir, tileOverridesDir } from './tileOverrides'
import { loadCharacterData } from './characterData'
import type { OverlaySession } from './overlay'

const CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

async function loadMapData(mapId: number, lang: string, forceRefresh: boolean) {
  const cacheKey = `${mapId}:${lang}`
  const cached = cacheStore.get(cacheKey)
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached
  }

  const [mapInfo, labelTree, points, areas] = await Promise.all([
    fetchMapInfo(mapId, lang),
    fetchLabelTree(mapId, lang),
    fetchPointList(mapId, lang),
    // get_area_pageLabel turns out to be global — it returns the same full
    // area list (every Teyvat nation plus every sub-map jump point)
    // regardless of which map_id it's queried with. .catch(() => []) is kept
    // as a defensive fallback in case that ever isn't true for some map_id.
    fetchAreaLabels(mapId, lang).catch(() => [])
  ])
  const entry = { fetchedAt: Date.now(), mapInfo, labelTree, points, areas }
  cacheStore.set(cacheKey, entry)
  return entry
}

export function registerIpcHandlers(overlay: OverlaySession): void {
  ipcMain.handle('map:getData', async (_event, lang: string, forceRefresh = false, mapId = TEYVAT_MAP_ID) => {
    return loadMapData(mapId, lang, forceRefresh)
  })

  ipcMain.handle('characters:getData', (_event, forceRefresh = false) => loadCharacterData(forceRefresh))

  ipcMain.handle('collected:getAll', () => [...getCollectedIds()])

  ipcMain.handle('collected:toggle', (_event, pointId: number) => toggleCollected(pointId))

  ipcMain.handle('collected:resetLabels', async (_event, labelIds: number[], lang: string, mapId = TEYVAT_MAP_ID) => {
    const { points } = await loadMapData(mapId, lang, false)
    return resetCollectedForLabels(new Set(labelIds), points)
  })

  ipcMain.handle('tiles:getOverrides', (_event, mapId: number) => getTileOverrides(mapId))
  ipcMain.handle('tiles:getOverridesDir', (_event, mapId: number) => tileOverridesDir(mapId))
  ipcMain.handle('tiles:openOverridesDir', (_event, mapId: number) => openTileOverridesDir(mapId))

  ipcMain.on('overlay:toggleInteractive', () => overlay.toggleInteractive())

  // Custom window chrome controls (the window is frameless — see overlay.ts —
  // so there's no native titlebar/traffic lights to click for these).
  ipcMain.on('window:minimize', () => overlay.window.minimize())
  // app.quit(), not overlay.window.close(): this is a single-window utility,
  // not a multi-window Mac app, and window-all-closed intentionally doesn't
  // quit on darwin (standard Mac convention for apps that expect a Dock
  // relaunch flow). Without this, clicking the red button just hid the
  // window while the process, its global Alt+G shortcut, and Dock icon all
  // kept running — "closes badly" from the user's perspective, since nothing
  // visibly happened and the app never actually exited.
  ipcMain.on('window:close', () => app.quit())
}
