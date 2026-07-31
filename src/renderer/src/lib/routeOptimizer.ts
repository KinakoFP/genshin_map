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
