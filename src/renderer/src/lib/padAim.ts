import type L from 'leaflet'
import type { MapPoint } from '../../../shared/mapTypes'
import { gameToPixel, pixelToLatLng } from './coordTransform'

/** How far from the map's centre (px) the controller still reaches a point. */
const REACH = 140

/** The points the controller can aim at, placed once so that aiming again on every move costs next to nothing. */
export interface PadIndex {
  points: MapPoint[]
  lat: Float64Array
  lng: Float64Array
}

export interface PadAim {
  point: MapPoint
  lat: number
  lng: number
  /** Pixels from the map's centre. */
  dist: number
}

export function padIndex(points: MapPoint[], origin: [number, number]): PadIndex {
  const lat = new Float64Array(points.length)
  const lng = new Float64Array(points.length)
  points.forEach((p, i) => {
    const [px, py] = gameToPixel(p.x_pos, p.y_pos, origin)
    ;[lat[i], lng[i]] = pixelToLatLng(px, py)
  })
  return { points, lat, lng }
}

/**
 * Nearest point to the map's centre still to collect (✕), and nearest one
 * already collected (□ unchecks it).
 */
export function padAim(map: L.Map, index: PadIndex, collected: Set<number>): { next: PadAim | null; done: PadAim | null } {
  const c = map.getCenter()
  // CRS.Simple: pixels are the coordinates times the zoom's scale.
  const scale = map.getZoomScale(map.getZoom(), 0)
  const reach = REACH / scale
  const best: { next: PadAim | null; done: PadAim | null } = { next: null, done: null }
  const { points, lat, lng } = index
  for (let i = 0; i < points.length; i++) {
    const dy = lat[i] - c.lat
    if (dy > reach || dy < -reach) continue
    const dx = lng[i] - c.lng
    if (dx > reach || dx < -reach) continue
    const dist = Math.hypot(dx, dy) * scale
    if (dist > REACH) continue
    const side = collected.has(points[i].id) ? 'done' : 'next'
    const cur = best[side]
    if (!cur || dist < cur.dist) best[side] = { point: points[i], lat: lat[i], lng: lng[i], dist }
  }
  return best
}
