import { useEffect, useMemo, useState } from 'react'
import { TEYVAT_MAP_ID, type MapPoint } from '../../../shared/mapTypes'
import { loadMap } from '../lib/mapData'
import { LANG } from './useMapData'

/** One playable map (Teyvat or a sub-map), named in the UI language. */
export interface MapEntry {
  id: number
  name: string
}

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
  /** Every map that loaded, Teyvat first, in HoYoLAB's catalogue order. */
  maps: MapEntry[]
} {
  const [byMap, setByMap] = useState<Map<number, MapPoint[]>>(new Map())
  const [names, setNames] = useState<Map<number, string>>(new Map())
  // Sub-map ids come from HoYoLAB's map catalogue (payload.mapIds), falling
  // back to the area list (every area whose map_id isn't Teyvat is a sub-map
  // jump point) — either way new sub-maps show up without a code change.
  // `null` until the Teyvat payload is in.
  const [expectedIds, setExpectedIds] = useState<number[] | null>(null)

  useEffect(() => {
    let cancelled = false
    // In one go for the sub-maps: the index below covers 90 000 points, and
    // rebuilding it for each small map in turn costs a lot of memory churn.
    const store = (maps: { id: number; points: MapPoint[]; name?: string }[]): void => {
      if (cancelled) return
      setByMap((prev) => new Map([...prev, ...maps.map((m) => [m.id, m.points] as const)]))
      setNames((prev) => new Map([...prev, ...maps.flatMap((m) => (m.name ? [[m.id, m.name] as const] : []))]))
    }
    loadMap(LANG, TEYVAT_MAP_ID)
      .then((teyvat) => {
        if (cancelled) return
        store([{ id: TEYVAT_MAP_ID, points: teyvat.points, name: teyvat.mapInfo.name }])
        const catalogue = teyvat.mapIds?.length ? teyvat.mapIds : teyvat.areas.map((a) => a.map_id)
        const subIds = [...new Set(catalogue)].filter((id) => id !== TEYVAT_MAP_ID)
        setExpectedIds([TEYVAT_MAP_ID, ...subIds])
        void Promise.all(
          subIds.map((id) =>
            loadMap(LANG, id).then(
              (r) => ({ id, points: r.points, name: r.mapInfo.name }),
              // A sub-map with no tiles yet (fetchMapInfo throws) is skipped,
              // but still counted as settled so `loaded` can become true.
              () => ({ id, points: [] })
            )
          )
        ).then(store)
      })
      .catch(() => {})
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

  const loaded = expectedIds !== null && expectedIds.every((id) => byMap.has(id))

  const maps = useMemo(
    () =>
      (expectedIds ?? [TEYVAT_MAP_ID])
        .filter((id) => names.has(id))
        .map((id) => ({ id, name: names.get(id)! })),
    [expectedIds, names]
  )

  return { pointsByLabel, loaded, maps }
}
