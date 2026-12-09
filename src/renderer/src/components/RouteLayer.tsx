import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import { optimizedRoute, type RoutablePoint } from '../lib/routeOptimizer'

/**
 * Draws the path through the current farming-tour group (see useRouteTour):
 * from the nearest waypoint when there is one (you teleport there, then walk),
 * else from the view center, ordered nearest-neighbor then untangled with
 * 2-opt. Recomputed only when the tour moves to another group, never on pan/zoom.
 */
export function RouteLayer({
  stops,
  anchor
}: {
  stops: RoutablePoint[] | null
  /** Nearest teleport waypoint / Statue of the Seven to the group, if close enough. */
  anchor: { lat: number; lng: number; name: string } | null
}): null {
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
    if (!stops || stops.length === 0) return

    const start = anchor ?? map.getCenter()
    const ordered = optimizedRoute(stops, start)
    const line = (anchor ? [[anchor.lat, anchor.lng]] : []).concat(ordered.map((p) => [p.lat, p.lng])) as L.LatLngTuple[]
    if (line.length < 2) return

    L.polyline(line, { color: '#d8c7a0', weight: 2.5, dashArray: '2 8', opacity: 0.9, lineCap: 'round' }).addTo(group)
    if (anchor) {
      L.circleMarker([anchor.lat, anchor.lng], {
        radius: 9,
        color: '#d8c7a0',
        weight: 2,
        fillColor: '#0e1114',
        fillOpacity: 0.6,
        interactive: false
      })
        .bindTooltip(`Départ : ${anchor.name}`, { direction: 'top', offset: [0, -8], className: 'route-anchor-tip' })
        .addTo(group)
        .openTooltip()
    }
  }, [map, stops, anchor])

  return null
}
