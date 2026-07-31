import type { MapPoint } from '../../../shared/mapTypes'
import { nearestNeighborRoute } from './routeOptimizer'
import { getFloorInfo } from './floors'

/**
 * Single-linkage clustering on raw game-world x_pos/y_pos: two points land in
 * the same group if there's a chain of points each within `radius` of the
 * next AND on the same floor (see lib/floors.ts) — two points can have
 * near-identical x_pos/y_pos while being on different floors of the same
 * structure (that's the whole reason floors needed modeling at all), and a
 * farming patch must never silently splice those together as if they were
 * a few steps apart. O(n²) pair comparisons, but this runs once per tour
 * start (not per frame/pan) on at most a few thousand points for one
 * material — trivial in practice. Chain-linking (rather than "must be close
 * to the group's first point") is deliberate: a real farming patch is often
 * an elongated trail along a hillside/riverbank, not a tight circular blob.
 */
export function groupPointsByProximity(
  points: MapPoint[],
  radius: number,
  floorOrdinals: Map<number, number[]>
): MapPoint[][] {
  const n = points.length
  const floorKeys = points.map((p) => getFloorInfo(p, floorOrdinals).key)
  const parent = Array.from({ length: n }, (_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const union = (a: number, b: number): void => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[ra] = rb
  }

  const radiusSq = radius * radius
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (floorKeys[i] !== floorKeys[j]) continue
      const dx = points[i].x_pos - points[j].x_pos
      const dy = points[i].y_pos - points[j].y_pos
      if (dx * dx + dy * dy <= radiusSq) union(i, j)
    }
  }

  const groups = new Map<number, MapPoint[]>()
  for (let i = 0; i < n; i++) {
    const root = find(i)
    const group = groups.get(root)
    if (group) group.push(points[i])
    else groups.set(root, [points[i]])
  }
  return [...groups.values()]
}

/** Centroid of a group's game-world coordinates. */
function centroid(group: MapPoint[]): { x: number; y: number } {
  let sx = 0
  let sy = 0
  for (const p of group) {
    sx += p.x_pos
    sy += p.y_pos
  }
  return { x: sx / group.length, y: sy / group.length }
}

/**
 * Orders groups into a farming tour via nearest-neighbor over their
 * centroids, starting from whichever group is closest to `start` (typically
 * the current map view center) — reuses the same greedy heuristic already
 * used for ordering stops within a group, just applied one level up.
 */
export function orderGroupsFromStart(groups: MapPoint[][], start: { x: number; y: number }): MapPoint[][] {
  const centroidRoute = nearestNeighborRoute(
    groups.map((group, i) => {
      const c = centroid(group)
      return { id: i, lat: c.x, lng: c.y }
    }),
    { lat: start.x, lng: start.y }
  )
  return centroidRoute.map((stop) => groups[stop.id])
}
