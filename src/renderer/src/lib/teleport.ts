import type { MapPoint } from '../../../shared/mapTypes'
import { optimizedRoute, pathLength } from './routeOptimizer'

/** Teleport waypoints + Statues of the Seven (label ids are the same on every map). */
export const TELEPORT_LABEL_IDS = [2, 3]
/** Beyond this (map units) from the group, a teleport isn't worth naming. */
const MAX_TELEPORT_DISTANCE = 1500

export interface TeleportOption {
  point: MapPoint
  name: string
  /** Walk from the teleport through every point of the group (map units). */
  walk: number
}

const routable = (p: MapPoint) => ({ id: p.id, lat: p.x_pos, lng: p.y_pos })

/**
 * Where to teleport before a route group: the closest teleports, ordered by
 * the walk they leave (teleport, then the group's points in route order), not
 * by distance to the group's centre — a waypoint by the first chest beats one
 * in the middle of a cliff. Several, since the best may not be unlocked yet.
 */
export function teleportOptions(teleports: MapPoint[], group: MapPoint[], max = 3): TeleportOption[] {
  if (group.length === 0) return []
  const stops = group.map(routable)
  const near = teleports
    .map((t) => ({ t, d: Math.min(...group.map((p) => Math.hypot(t.x_pos - p.x_pos, t.y_pos - p.y_pos))) }))
    .filter((x) => x.d < MAX_TELEPORT_DISTANCE)
    .sort((a, b) => a.d - b.d)
    .slice(0, 8)
  return near
    .map(({ t }) => {
      const start = { lat: t.x_pos, lng: t.y_pos }
      return {
        point: t,
        name: t.label_id === 2 ? 'Statue des Sept' : 'Point de téléportation',
        walk: pathLength(optimizedRoute(stops, start), start)
      }
    })
    .sort((a, b) => a.walk - b.walk)
    .slice(0, max)
}
