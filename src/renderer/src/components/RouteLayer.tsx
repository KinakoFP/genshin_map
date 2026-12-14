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
  anchor,
  upcoming = [],
  keepLast = false
}: {
  stops: RoutablePoint[] | null
  /** Nearest teleport waypoint / Statue of the Seven to the group, if close enough. */
  anchor: { lat: number; lng: number; name: string } | null
  /** The next groups (their centre and size), drawn faintly after this one. */
  upcoming?: { lat: number; lng: number; count: number }[]
  /** The last stop is a lock: visit every other stop first. */
  keepLast?: boolean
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
    const ordered =
      keepLast && stops.length > 1
        ? [...optimizedRoute(stops.slice(0, -1), start), stops[stops.length - 1]]
        : optimizedRoute(stops, start)
    const line = (anchor ? [[anchor.lat, anchor.lng]] : []).concat(ordered.map((p) => [p.lat, p.lng])) as L.LatLngTuple[]
    if (line.length < 2) return

    L.polyline(line, { color: '#d8c7a0', weight: 2.5, dashArray: '2 8', opacity: 0.9, lineCap: 'round' }).addTo(group)

    // Where to go after this group: a faint path to the next ones, numbered.
    if (upcoming.length > 0) {
      const last = line[line.length - 1]
      const ahead = [last, ...upcoming.map((u) => [u.lat, u.lng] as L.LatLngTuple)]
      L.polyline(ahead, { color: '#d8c7a0', weight: 2, dashArray: '1 10', opacity: 0.35, interactive: false }).addTo(group)
      upcoming.forEach((u, i) =>
        L.marker([u.lat, u.lng], {
          interactive: false,
          icon: L.divIcon({
            className: 'route-next',
            html: `<span>${i + 2}</span>`,
            iconSize: [24, 24]
          }),
          title: `Ensuite : ${u.count} point${u.count > 1 ? 's' : ''}`
        }).addTo(group)
      )
    }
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
  }, [map, stops, anchor, upcoming, keepLast])

  return null
}
