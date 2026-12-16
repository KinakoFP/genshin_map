import { useCallback, useEffect, useState } from 'react'
import { loadMap } from '../lib/mapData'
import { TEYVAT_MAP_ID, type MapDataPayload } from '../../../shared/mapTypes'

export type MapData = MapDataPayload

const LANG = 'fr-fr'

export function useMapData(mapId: number = TEYVAT_MAP_ID): {
  data: MapData | null
  loading: boolean
  error: string | null
  refresh: () => void
} {
  const [data, setData] = useState<MapData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    (forceRefresh = false) => {
      setLoading(true)
      setError(null)
      loadMap(LANG, mapId, forceRefresh)
        .then((result: MapData) => setData(result))
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false))
    },
    [mapId]
  )

  useEffect(() => load(false), [load])

  return { data, loading, error, refresh: () => load(true) }
}

export { LANG }
