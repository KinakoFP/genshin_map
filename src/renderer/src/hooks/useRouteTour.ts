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

export interface RouteTourState {
  activeLabelId: number | null
  currentGroupPoints: MapPoint[] | null
  groupIndex: number
  groupCount: number
  start: (labelId: number) => void
  stop: () => void
  next: () => void
  prev: () => void
}

export function useRouteTour({
  points,
  origin,
  collected,
  mapInstance,
  floorOrdinals
}: {
  points: MapPoint[]
  origin: [number, number]
  collected: Set<number>
  mapInstance: L.Map | null
  /** Passed through to groupPointsByProximity so a farming patch never
   *  chain-links two points that sit at the same x/y but on different
   *  floors — see lib/floors.ts and routeGrouping.ts. */
  floorOrdinals: Map<number, number[]>
}): RouteTourState {
  const [activeLabelId, setActiveLabelId] = useState<number | null>(null)
  const [groups, setGroups] = useState<MapPoint[][]>([])
  const [groupIndex, setGroupIndex] = useState(0)
  const mapInstanceRef = useRef(mapInstance)
  mapInstanceRef.current = mapInstance

  const flyToGroup = useCallback(
    (group: MapPoint[]) => {
      const map = mapInstanceRef.current
      const bounds = pointsToBounds(group, origin)
      if (map && bounds) map.flyToBounds(bounds, { padding: [80, 80], duration: 0.8, maxZoom: 2 })
    },
    [origin]
  )

  const start = useCallback(
    (labelId: number) => {
      const labelPoints = points.filter((p) => p.label_id === labelId)
      if (labelPoints.length === 0) return

      const rawGroups = groupPointsByProximity(labelPoints, GROUP_RADIUS, floorOrdinals)
      const map = mapInstanceRef.current
      const center = map?.getCenter()
      const startPos = center ? latLngToGame(center.lat, center.lng, origin) : [labelPoints[0].x_pos, labelPoints[0].y_pos]
      const ordered = orderGroupsFromStart(rawGroups, { x: startPos[0], y: startPos[1] })

      setActiveLabelId(labelId)
      setGroups(ordered)
      setGroupIndex(0)
      flyToGroup(ordered[0])
    },
    [points, origin, flyToGroup, floorOrdinals]
  )

  const stop = useCallback(() => {
    setActiveLabelId(null)
    setGroups([])
    setGroupIndex(0)
  }, [])

  const next = useCallback(() => {
    setGroupIndex((i) => {
      const nextIndex = Math.min(i + 1, groups.length - 1)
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

  const currentGroupPoints = activeLabelId !== null ? (groups[groupIndex] ?? null) : null

  // Auto-advance once every point in the active group has been checked off.
  // Re-runs (and re-guards) on every `collected` change, so un-checking a
  // point during the delay window correctly cancels the pending advance.
  useEffect(() => {
    if (activeLabelId === null || !currentGroupPoints) return
    const allCollected = currentGroupPoints.every((p) => collected.has(p.id))
    if (!allCollected) return

    const isLastGroup = groupIndex >= groups.length - 1
    const timeout = setTimeout(() => {
      if (isLastGroup) {
        stop()
      } else {
        const nextIndex = groupIndex + 1
        setGroupIndex(nextIndex)
        flyToGroup(groups[nextIndex])
      }
    }, ADVANCE_DELAY_MS)
    return () => clearTimeout(timeout)
  }, [collected, activeLabelId, groupIndex, groups, currentGroupPoints, stop, flyToGroup])

  return useMemo(
    () => ({
      activeLabelId,
      currentGroupPoints,
      groupIndex,
      groupCount: groups.length,
      start,
      stop,
      next,
      prev
    }),
    [activeLabelId, currentGroupPoints, groupIndex, groups.length, start, stop, next, prev]
  )
}
