import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'

export interface ChainLink {
  from: [number, number]
  to: [number, number]
  /** The piece is taken. */
  done: boolean
}

/**
 * Thin lines from each puzzle piece to its lock (Explo tab, see lib/explore.ts),
 * drawn under the markers: bright while the piece is still to take, faint once taken.
 */
export function ChainLayer({ links }: { links: ChainLink[] }): null {
  const map = useMap()
  const layerRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    const group = L.layerGroup()
    layerRef.current = group
    group.addTo(map)
    return () => {
      map.removeLayer(group)
      layerRef.current = null
    }
  }, [map])

  useEffect(() => {
    const group = layerRef.current
    if (!group) return
    group.clearLayers()
    for (const l of links)
      L.polyline([l.from, l.to], {
        color: l.done ? '#8fd0a4' : '#e6c27a',
        weight: l.done ? 1.5 : 2,
        opacity: l.done ? 0.35 : 0.85,
        dashArray: l.done ? undefined : '4 6',
        interactive: false
      }).addTo(group)
  }, [links])

  return null
}
