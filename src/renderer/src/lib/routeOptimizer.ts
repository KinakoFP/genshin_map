export interface RoutablePoint {
  id: number
  lat: number
  lng: number
}

function distance(a: RoutablePoint, b: RoutablePoint): number {
  const dx = a.lat - b.lat
  const dy = a.lng - b.lng
  return Math.sqrt(dx * dx + dy * dy)
}

/**
 * Greedy nearest-neighbor ordering, starting from whichever point is closest
 * to `start`. Good enough for a farming loop (a handful to a few dozen
 * stops within one screen) — not a real TSP solver, but nobody needs the
 * mathematically optimal route through a cluster of flowers.
 */
export function nearestNeighborRoute(points: RoutablePoint[], start: { lat: number; lng: number }): RoutablePoint[] {
  if (points.length === 0) return []
  const remaining = [...points]

  let startIdx = 0
  let startDist = Infinity
  for (let i = 0; i < remaining.length; i++) {
    const d = distance(remaining[i], { id: -1, ...start })
    if (d < startDist) {
      startDist = d
      startIdx = i
    }
  }

  const route: RoutablePoint[] = [remaining.splice(startIdx, 1)[0]]
  while (remaining.length > 0) {
    const last = route[route.length - 1]
    let nearestIdx = 0
    let nearestDist = Infinity
    for (let i = 0; i < remaining.length; i++) {
      const d = distance(last, remaining[i])
      if (d < nearestDist) {
        nearestDist = d
        nearestIdx = i
      }
    }
    route.push(remaining.splice(nearestIdx, 1)[0])
  }
  return route
}

/**
 * 2-opt pass over an open path whose first stop stays fixed: repeatedly
 * reverses any segment whose reversal shortens the path, which is exactly
 * what removes the self-crossings and back-and-forth zigzags greedy
 * nearest-neighbor leaves behind. O(n²) per sweep; capped sweeps keep it
 * instant for the few hundred stops a tour ever has.
 */
export function twoOpt<T extends RoutablePoint>(route: T[], maxSweeps = 50): T[] {
  const path = [...route]
  const n = path.length
  if (n < 4) return path
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let improved = false
    for (let i = 0; i < n - 2; i++) {
      for (let j = i + 2; j < n; j++) {
        const a = path[i]
        const b = path[i + 1]
        const c = path[j]
        const d = j + 1 < n ? path[j + 1] : null // open path: the last edge has no successor
        const before = distance(a, b) + (d ? distance(c, d) : 0)
        const after = distance(a, c) + (d ? distance(b, d) : 0)
        if (after < before - 1e-9) {
          // Reverse path[i+1..j]
          for (let lo = i + 1, hi = j; lo < hi; lo++, hi--) {
            const tmp = path[lo]
            path[lo] = path[hi]
            path[hi] = tmp
          }
          improved = true
        }
      }
    }
    if (!improved) break
  }
  return path
}

/**
 * Nearest-neighbor seed then 2-opt, as an open path that begins at `start`
 * (the nearest waypoint, or the view center). `start` is not part of the result.
 */
export function optimizedRoute<T extends RoutablePoint>(points: T[], start: { lat: number; lng: number }): T[] {
  if (points.length < 2) return [...points]
  const anchor = { id: -1, lat: start.lat, lng: start.lng } as T
  const seeded = nearestNeighborRoute(points, start) as T[]
  return twoOpt([anchor, ...seeded]).slice(1)
}

/** Length of an open path (same units as the points), optionally from `start`. */
export function pathLength(points: RoutablePoint[], start?: { lat: number; lng: number }): number {
  let total = 0
  let prev: RoutablePoint | null = start ? { id: -1, ...start } : null
  for (const p of points) {
    if (prev) total += distance(prev, p)
    prev = p
  }
  return total
}
