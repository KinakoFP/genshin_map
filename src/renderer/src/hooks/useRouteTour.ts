import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type L from 'leaflet'
import type { MapPoint } from '../../../shared/mapTypes'
import { latLngToGame, pointsToBounds } from '../lib/coordTransform'
import { groupPointsByProximity, orderGroupsFromStart } from '../lib/routeGrouping'

// Chain-link radius (game-world units) for grouping a material's points into
// farming patches — see routeGrouping.ts. Calibrated against real point
// spacing (median nearest-neighbor distance ~38, p90 ~76 for a dense
// material), tuned to keep one localized patch together without merging
// distinct farming spots. Adjust here if groups feel too big/fragmented.
const GROUP_RADIUS = 200

// How long to linger on a just-completed group before flying to the next —
// long enough to see the last marker flip to "collected" rather than the map
// yanking away mid-click.
const ADVANCE_DELAY_MS = 600

export interface RouteTourOptions {
  /** Specialty cap per label: stop adding patches once this many not-yet-
   *  collected points are on the route (1 point = 1 item for specialties). */
  targets?: Record<number, number>
  /** Only these points (the region farm's zones still to do). */
  pointIds?: Set<number>
  /** Ready-made stops (point ids, in visiting order): a puzzle's pieces then
   *  its lock stay one stop instead of being split by distance. */
  groups?: number[][]
}

export interface RouteTourState {
  /** The single label being toured, or null (no tour, or a multi-label tour). */
  activeLabelId: number | null
  /** Every label in the tour (empty when none is active). */
  activeLabelIds: number[]
  targets: Record<number, number>
  /** Uncollected points of each targeted label across the whole route. */
  routeAvailable: Record<number, number>
  currentGroupPoints: MapPoint[] | null
  /** The next groups still to pick (up to 2), to preview where to go next. */
  upcomingGroups: MapPoint[][]
  groupIndex: number
  groupCount: number
  /** Each group ends with its lock (ready-made groups): draw the path to it last. */
  lockLast: boolean
  start: (labelIds: number | number[], options?: RouteTourOptions) => void
  stop: () => void
  next: () => void
  prev: () => void
}

export function useRouteTour({
  points,
  origin,
  collected,
  mapInstance,
  floorOrdinals,
  autoAdvance = true
}: {
  points: MapPoint[]
  origin: [number, number]
  collected: Set<number>
  mapInstance: L.Map | null
  /** Passed through to groupPointsByProximity so a farming patch never
   *  chain-links two points that sit at the same x/y but on different
   *  floors — see lib/floors.ts and routeGrouping.ts. */
  floorOrdinals: Map<number, number[]>
  /** Move on by itself once every point of the group is collected. */
  autoAdvance?: boolean
}): RouteTourState {
  const [activeLabelIds, setActiveLabelIds] = useState<number[]>([])
  const [targets, setTargets] = useState<Record<number, number>>({})
  const activeLabelId = activeLabelIds.length === 1 ? activeLabelIds[0] : null
  const tourActive = activeLabelIds.length > 0
  const [groups, setGroups] = useState<MapPoint[][]>([])
  const [groupIndex, setGroupIndex] = useState(0)
  const [lockLast, setLockLast] = useState(false)
  const mapInstanceRef = useRef(mapInstance)
  mapInstanceRef.current = mapInstance
  // Read at start() time only: a tour's patch list shouldn't reshuffle as you pick.
  const collectedRef = useRef(collected)
  collectedRef.current = collected

  const flyToGroup = useCallback(
    (group: MapPoint[]) => {
      const map = mapInstanceRef.current
      const bounds = pointsToBounds(group, origin)
      if (map && bounds) map.flyToBounds(bounds, { padding: [80, 80], duration: 0.8, maxZoom: 2 })
    },
    [origin]
  )

  const start = useCallback(
    (labelIdOrIds: number | number[], options: RouteTourOptions = {}) => {
      const labelIds = Array.isArray(labelIdOrIds) ? labelIdOrIds : [labelIdOrIds]
      const wanted = new Set(labelIds)
      const only = options.pointIds
      const labelPoints = points.filter((p) => wanted.has(p.label_id) && (!only || only.has(p.id)))
      if (labelPoints.length === 0) return
      const caps = options.targets ?? {}
      const capped = Object.keys(caps).length > 0

      // Several materials in one tour are grouped together, so a patch where
      // the specialty grows next to the enemy camp becomes a single stop.
      const byId = new Map(labelPoints.map((p) => [p.id, p]))
      let rawGroups = options.groups
        ? options.groups
            .map((ids) => ids.map((id) => byId.get(id)).filter((p): p is MapPoint => !!p))
            .filter((g) => g.length > 0)
        : groupPointsByProximity(labelPoints, GROUP_RADIUS, floorOrdinals)
      if (rawGroups.length === 0) return
      // A tour with a quantity goal skips patches already fully picked.
      if (capped) {
        const open = rawGroups.filter((g) => g.some((p) => !collectedRef.current.has(p.id)))
        if (open.length > 0) rawGroups = open
      }
      const map = mapInstanceRef.current
      const center = map?.getCenter()
      const startPos = center ? latLngToGame(center.lat, center.lng, origin) : [labelPoints[0].x_pos, labelPoints[0].y_pos]
      let ordered = orderGroupsFromStart(rawGroups, { x: startPos[0], y: startPos[1] })

      if (capped) {
        // Walk the optimized order and keep a patch only while it still
        // contributes something needed: a capped label below its goal, or any
        // uncapped label (bosses, enemies: drop counts aren't 1:1).
        const have: Record<number, number> = {}
        ordered = ordered.filter((group) => {
          let useful = false
          for (const p of group) {
            if (collectedRef.current.has(p.id)) continue
            const cap = caps[p.label_id]
            if (cap === undefined) useful = true
            else if ((have[p.label_id] ?? 0) < cap) useful = true
          }
          if (!useful) return false
          for (const p of group) {
            if (!collectedRef.current.has(p.id) && caps[p.label_id] !== undefined)
              have[p.label_id] = (have[p.label_id] ?? 0) + 1
          }
          return true
        })
        if (ordered.length === 0) return
      }

      setActiveLabelIds(labelIds)
      setLockLast(!!options.groups)
      setTargets(caps)
      setGroups(ordered)
      setGroupIndex(0)
      flyToGroup(ordered[0])
    },
    [points, origin, flyToGroup, floorOrdinals]
  )

  const stop = useCallback(() => {
    setActiveLabelIds([])
    setTargets({})
    setGroups([])
    setGroupIndex(0)
  }, [])

  const next = useCallback(() => {
    setGroupIndex((i) => {
      // Skip patches already fully picked (by hand, or on an earlier run).
      let nextIndex = Math.min(i + 1, groups.length - 1)
      while (nextIndex < groups.length - 1 && groups[nextIndex].every((p) => collectedRef.current.has(p.id))) nextIndex++
      if (groups[nextIndex]) flyToGroup(groups[nextIndex])
      return nextIndex
    })
  }, [groups, flyToGroup])

  const prev = useCallback(() => {
    setGroupIndex((i) => {
      const prevIndex = Math.max(i - 1, 0)
      if (groups[prevIndex]) flyToGroup(groups[prevIndex])
      return prevIndex
    })
  }, [groups, flyToGroup])

  const currentGroupPoints = tourActive ? (groups[groupIndex] ?? null) : null
  const upcomingGroups = useMemo(() => {
    if (!tourActive) return []
    const out: MapPoint[][] = []
    for (let i = groupIndex + 1; i < groups.length && out.length < 2; i++) {
      if (!groups[i].every((p) => collected.has(p.id))) out.push(groups[i])
    }
    return out
  }, [tourActive, groups, groupIndex, collected])

  const routeAvailable = useMemo(() => {
    const counts: Record<number, number> = {}
    for (const group of groups)
      for (const p of group) if (targets[p.label_id] !== undefined) counts[p.label_id] = (counts[p.label_id] ?? 0) + 1
    return counts
  }, [groups, targets])

  // Auto-advance once every point in the active group has been checked off.
  // Re-runs (and re-guards) on every `collected` change, so un-checking a
  // point during the delay window correctly cancels the pending advance.
  useEffect(() => {
    if (!autoAdvance || !tourActive || !currentGroupPoints) return
    const allCollected = currentGroupPoints.every((p) => collected.has(p.id))
    if (!allCollected) return

    const isLastGroup = groupIndex >= groups.length - 1
    const timeout = setTimeout(() => {
      if (isLastGroup) stop()
      else next()
    }, ADVANCE_DELAY_MS)
    return () => clearTimeout(timeout)
  }, [autoAdvance, collected, tourActive, groupIndex, groups, currentGroupPoints, stop, next])

  return useMemo(
    () => ({
      activeLabelId,
      activeLabelIds,
      targets,
      routeAvailable,
      currentGroupPoints,
      upcomingGroups,
      groupIndex,
      groupCount: groups.length,
      lockLast,
      start,
      stop,
      next,
      prev
    }),
    [activeLabelId, activeLabelIds, targets, routeAvailable, currentGroupPoints, upcomingGroups, groupIndex, groups.length, lockLast, start, stop, next, prev]
  )
}
