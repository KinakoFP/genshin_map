import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import { nearestNeighborRoute, type RoutablePoint } from '../lib/routeOptimizer'

/**
 * Draws a short dashed line through the current farming-tour group's points
 * (see useRouteTour) — a handful of nearby stops, ordered nearest-neighbor
 * from the map's current center. Unlike the old viewport-wide route overlay,
 * this set is small and stable: it only changes when the tour advances to a
 * new group, never on pan/zoom, so there's no per-frame recompute and no
 * numbering that jumps around as you look at different parts of the map.
 */
export function RouteLayer({ stops }: { stops: RoutablePoint[] | null }): null {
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
    if (!stops || stops.length < 2) return

    const center = map.getCenter()
    const ordered = nearestNeighborRoute(stops, { lat: center.lat, lng: center.lng })

    L.polyline(
      ordered.map((p) => [p.lat, p.lng]),
      { color: '#8fe3d3', weight: 2.5, dashArray: '2 8', opacity: 0.9, lineCap: 'round' }
    ).addTo(group)
  }, [map, stops])

  return null
}
