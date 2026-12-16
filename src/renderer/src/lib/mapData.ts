import { TEYVAT_MAP_ID, type MapDataPayload, type MapPoint, type PointRow } from '../../../shared/mapTypes'

/** Rows from the backend (hoyolab.rs point_row) into the objects the app uses. */
function toPoint(r: PointRow): MapPoint {
  const point: MapPoint = { id: r[0], label_id: r[1], x_pos: r[2], y_pos: r[3], area_id: r[4], z_level: r[5] }
  if (r.length > 6) point.point_group = { group_id: r[6]!, floor_id: r[7]! }
  return point
}

async function fetchMap(lang: string, force: boolean, mapId: number): Promise<MapDataPayload> {
  const raw = await window.api.getMapData(lang, force, mapId)
  const points = raw.points as (PointRow | MapPoint)[]
  // In place: the rows are dropped as the points are built.
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (Array.isArray(p)) points[i] = toPoint(p)
  }
  return raw as MapDataPayload
}

const loading = new Map<number, Promise<MapDataPayload>>()
let teyvat: Promise<MapDataPayload> | null = null

/**
 * A map's data, loaded once however many ask: the map on screen and the
 * game-wide index share Teyvat's 90 000 points instead of holding a copy each.
 */
export function loadMap(lang: string, mapId: number, force = false): Promise<MapDataPayload> {
  if (!force) {
    const known = mapId === TEYVAT_MAP_ID ? teyvat : loading.get(mapId)
    if (known) return known
  }
  const p = fetchMap(lang, force, mapId)
  if (mapId === TEYVAT_MAP_ID) {
    teyvat = p
    p.catch(() => teyvat === p && (teyvat = null))
  } else {
    loading.set(mapId, p)
    p.catch(() => {}).finally(() => loading.get(mapId) === p && loading.delete(mapId))
  }
  return p
}
