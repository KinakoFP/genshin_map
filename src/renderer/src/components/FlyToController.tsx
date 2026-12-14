import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import type { LatLngPair } from '../lib/coordTransform'

/** maxZoom keeps a single point (a quest start) from zooming into the tiles' pixels. */
export type FlyTarget = { bounds: [LatLngPair, LatLngPair]; maxZoom?: number } | null

/** Imperatively pans/zooms the map whenever a new fly target is requested (region jump, search locate). */
export function FlyToController({ target }: { target: FlyTarget }): null {
  const map = useMap()

  useEffect(() => {
    if (!target) return
    map.flyToBounds(target.bounds, { padding: [48, 48], duration: 1.1, maxZoom: target.maxZoom })
  }, [map, target])

  return null
}
