import { useEffect, useMemo, useState } from 'react'
import { TEYVAT_MAP_ID, type MapPoint } from '../../../shared/mapTypes'
import { SUBMAP_ID_BY_AREA_NAME } from '../data/subMaps'
import { LANG } from './useMapData'

const ALL_MAP_IDS: number[] = [TEYVAT_MAP_ID, ...new Set(Object.values(SUBMAP_ID_BY_AREA_NAME))]

export interface GlobalPoint {
  mapId: number
  point: MapPoint
}

/**
 * Background-loads every map's point list (Teyvat + every sub-map, e.g.
 * Enkanomiya) so the sidebar can count and locate labels game-wide instead
 * of only on whichever single map happens to be open. HoYoLAB's label
 * catalog (ids/names/tree shape, from /v2/map/label/tree) is identical
 * across every map_id — verified live: same 762 nodes, same ids, same names
 * on Teyvat and every sub-map — only each map's point_list differs. So no
 * tree merging is needed, just a union of points keyed by label_id.
 *
 * Fetches run independently of whichever map is currently on screen (that
 * one still goes through useMapData/App's `data` for actual rendering) —
 * each map's result is cached 6h on the main-process side (see main/ipc.ts),
 * so this costs one real network round trip per map per session at most.
 */
export function useAllMapsData(): {
  pointsByLabel: Map<number, GlobalPoint[]>
  loaded: boolean
} {
  const [byMap, setByMap] = useState<Map<number, MapPoint[]>>(new Map())

  useEffect(() => {
    let cancelled = false
    for (const mapId of ALL_MAP_IDS) {
      window.api
        .getMapData(LANG, false, mapId)
        .then((result) => {
          if (cancelled) return
          setByMap((prev) => {
            const next = new Map(prev)
            next.set(mapId, result.points)
            return next
          })
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [])

  const pointsByLabel = useMemo(() => {
    const map = new Map<number, GlobalPoint[]>()
    for (const [mapId, points] of byMap) {
      for (const point of points) {
        const entry: GlobalPoint = { mapId, point }
        const arr = map.get(point.label_id)
        if (arr) arr.push(entry)
        else map.set(point.label_id, [entry])
      }
    }
    return map
  }, [byMap])

  const loaded = ALL_MAP_IDS.every((id) => byMap.has(id))

  return { pointsByLabel, loaded }
}
