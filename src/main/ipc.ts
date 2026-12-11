import { app, ipcMain } from 'electron'
import {
  fetchAreaLabels,
  fetchLabelTree,
  fetchMapIds,
  fetchMapInfo,
  fetchPointInfo,
  fetchPointList,
  fetchZones,
  TEYVAT_MAP_ID
} from './hoyolabApi'
import type { PointInfo } from '../shared/mapTypes'
import { cacheStore, getCollectedIds, resetCollectedForLabels, toggleCollected } from './store'
import { getTileOverrides, openTileOverridesDir, tileOverridesDir } from './tileOverrides'
import { loadCharacterData } from './characterData'
import { loadTalentSheets } from './talentSheets'
import type { OverlaySession } from './overlay'
import type { MapLabelNode } from '../shared/mapTypes'

const CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

async function loadMapData(mapId: number, lang: string, forceRefresh: boolean) {
  const cacheKey = `${mapId}:${lang}`
  const cached = cacheStore.get(cacheKey)
  if (!forceRefresh && cached && cached.zones && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached
  }

  const [mapInfo, labelTree, points, areas, mapIds, zones] = await Promise.all([
    fetchMapInfo(mapId, lang),
    fetchLabelTree(mapId, lang),
    fetchPointList(mapId, lang),
    // get_area_pageLabel turns out to be global — it returns the same full
    // area list (every Teyvat nation plus every sub-map jump point)
    // regardless of which map_id it's queried with. .catch(() => []) is kept
    // as a defensive fallback in case that ever isn't true for some map_id.
    fetchAreaLabels(mapId, lang).catch(() => []),
    // Map catalogue (Teyvat + every sub-map); optional, see MapDataPayload.mapIds.
    fetchMapIds(lang).catch(() => undefined),
    // Zones for the region farm; optional too.
    fetchZones(mapId, lang).catch(() => [])
  ])
  // Label ids are shared across languages: tag each node with its English
  // name, used to match items whose French name differs from genshin-db's.
  if (lang !== 'en-us') {
    const english = await fetchLabelTree(mapId, 'en-us').catch(() => [] as MapLabelNode[])
    const enById = new Map<number, string>()
    const collect = (nodes: MapLabelNode[]): void =>
      nodes.forEach((n) => {
        enById.set(n.id, n.name)
        collect(n.children)
      })
    collect(english)
    const tag = (nodes: MapLabelNode[]): void =>
      nodes.forEach((n) => {
        n.name_en = enById.get(n.id)
        tag(n.children)
      })
    tag(labelTree)
  }
  const entry = { fetchedAt: Date.now(), mapInfo, labelTree, points, areas, mapIds, zones }
  cacheStore.set(cacheKey, entry)
  return entry
}

const pointInfoCache = new Map<string, Promise<PointInfo>>()

export function registerIpcHandlers(overlay: OverlaySession): void {
  ipcMain.handle('map:getPointInfo', (_event, pointId: number, lang: string, mapId = TEYVAT_MAP_ID) => {
    const key = `${mapId}:${lang}:${pointId}`
    let hit = pointInfoCache.get(key)
    if (!hit) {
      hit = fetchPointInfo(mapId, pointId, lang)
      hit.catch(() => pointInfoCache.delete(key))
      pointInfoCache.set(key, hit)
    }
    return hit
  })

  ipcMain.handle('map:getData', async (_event, lang: string, forceRefresh = false, mapId = TEYVAT_MAP_ID) => {
    return loadMapData(mapId, lang, forceRefresh)
  })

  ipcMain.handle('characters:getData', (_event, forceRefresh = false) => loadCharacterData(forceRefresh))

  ipcMain.handle('talents:getSheets', (_event, forceRefresh = false) => loadTalentSheets(forceRefresh))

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
