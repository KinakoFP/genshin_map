import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import type { LatLngPair } from '../lib/coordTransform'

export type FlyTarget = { bounds: [LatLngPair, LatLngPair] } | null

/** Imperatively pans/zooms the map whenever a new fly target is requested (region jump, search locate). */
export function FlyToController({ target }: { target: FlyTarget }): null {
  const map = useMap()

  useEffect(() => {
    if (!target) return
    map.flyToBounds(target.bounds, { padding: [48, 48], duration: 1.1 })
  }, [map, target])

  return null
}
