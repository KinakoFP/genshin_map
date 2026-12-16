import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import 'leaflet.markercluster'
import { useMap } from 'react-leaflet'
import type { MapLabelNode, MapPoint } from '../../../shared/mapTypes'
import { gameToPixel, pixelToLatLng } from '../lib/coordTransform'
import { getMarkerIcon } from '../lib/iconCache'
import { getFloorInfo, type FloorInfo } from '../lib/floors'

function flattenLabels(nodes: MapLabelNode[]): Map<number, MapLabelNode> {
  const map = new Map<number, MapLabelNode>()
  const visit = (list: MapLabelNode[]): void => {
    for (const node of list) {
      map.set(node.id, node)
      if (node.children.length) visit(node.children)
    }
  }
  visit(nodes)
  return map
}

function groupPointsByLabel(points: MapPoint[]): Map<number, MapPoint[]> {
  const map = new Map<number, MapPoint[]>()
  for (const point of points) {
    const arr = map.get(point.label_id)
    if (arr) arr.push(point)
    else map.set(point.label_id, [point])
  }
  return map
}

/** Markers kept beyond the visible map, as a share of its size. */
const MARGIN = 0.35
/** Refreshed each time the map has moved this share of the screen: often, so little at once. */
const STEP = 0.08

interface ClusterMeta {
  iconUrl: string
}

type ClusterableMarker = L.Marker & { clusterMeta?: ClusterMeta }

/**
 * Shows the icon of whichever material makes up most of the cluster, instead
 * of a bare number — a clump of 40 "Pourprinfleur fanée" pins should read as
 * that flower at a glance, not as an anonymous "40".
 */
function clusterIcon(cluster: L.MarkerCluster): L.DivIcon {
  const children = cluster.getAllChildMarkers() as ClusterableMarker[]
  const countByIcon = new Map<string, number>()
  for (const child of children) {
    const url = child.clusterMeta?.iconUrl
    if (!url) continue
    countByIcon.set(url, (countByIcon.get(url) ?? 0) + 1)
  }
  let dominantIcon = ''
  let dominantCount = 0
  for (const [url, n] of countByIcon) {
    if (n > dominantCount) {
      dominantIcon = url
      dominantCount = n
    }
  }

  const count = children.length
  const size = count < 10 ? 'sm' : count < 50 ? 'md' : 'lg'
  const img = dominantIcon ? `<img src="${dominantIcon}" alt="" draggable="false" />` : ''
  return L.divIcon({
    html: `<span class="cluster-badge cluster-badge--${size}">${img}<span class="cluster-badge__count">${count}</span></span>`,
    className: 'cluster-icon-wrapper',
    iconSize: [44, 44]
  })
}

interface TrackedMarker {
  marker: ClusterableMarker
  labelId: number
  collected: boolean
  floorInfo: FloorInfo
}

export function MarkerLayer({
  points,
  labelTree,
  origin,
  visibleLabelIds,
  collected,
  onToggleCollected,
  onSelectPoint,
  restrictToPointIds,
  floorOrdinals,
  selectedFloor
}: {
  points: MapPoint[]
  labelTree: MapLabelNode[]
  origin: [number, number]
  visibleLabelIds: Set<number>
  collected: Set<number>
  onToggleCollected: (pointId: number) => void
  /** Left click: open the point's detail popup (photo, hint). */
  onSelectPoint: (point: MapPoint) => void
  /** While a guided farming tour is active for `labelIds`, only those labels'
   *  points listed here (the current tour group) are shown — the rest of
   *  that label's points are held back until the tour advances to them. */
  restrictToPointIds?: { labelIds: Set<number>; pointIds: Set<number> } | null
  /** group_id -> sorted floor_ids, from lib/floors.ts buildFloorOrdinals() —
   *  used to compute each point's floor badge, and (together with
   *  `selectedFloor`) to filter which floor's points are shown. */
  floorOrdinals: Map<number, number[]>
  /** From FloorSelector: null shows every floor at once (default), a number
   *  restricts rendering to points whose FloorInfo.ordinal matches — points
   *  with no ordinal (surface, single-floor interiors) are unaffected either
   *  way since there's no ambiguity to resolve for them. */
  selectedFloor: number | null
}): null {
  const map = useMap()
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null)
  // Keyed by pointId, but only ever holds markers for label ids that are (or
  // were) actually visible this session — never the full dataset.
  const trackedRef = useRef<Map<number, TrackedMarker>>(new Map())
  const onToggleRef = useRef(onToggleCollected)
  onToggleRef.current = onToggleCollected
  const onSelectRef = useRef(onSelectPoint)
  onSelectRef.current = onSelectPoint

  const pointsByLabel = useMemo(() => groupPointsByLabel(points), [points])
  const labelsById = useMemo(() => flattenLabels(labelTree), [labelTree])

  // Just the empty cluster layer. Individual markers are built lazily below,
  // only for label ids the user actually turns on — building an L.marker (plus
  // its click closure) for all ~80k+ points on this map up front, including the
  // ~99% that stay hidden all session, was pure wasted CPU/memory on every
  // mount and a likely contributor to general map sluggishness.
  useEffect(() => {
    const clusterGroup = L.markerClusterGroup({
      // Lower radius = clusters need less on-screen spread before they split
      // apart, so groups break into individual markers earlier while zooming
      // in (at a lower zoom level) instead of staying clumped until much
      // closer in. Was 70.
      maxClusterRadius: 18,
      // No disableClusteringAtZoom: that was forcing every marker to render
      // unclustered from zoom -2 on (almost the whole -4..4 range) — on a
      // dense category (e.g. "Bois", ~11k points) that's thousands of live,
      // overlapping, un-clustered DOM markers stacked on screen at once, both
      // ugly and the main source of map lag. Leaving this unset falls back to
      // maxClusterRadius's normal pixel-distance clustering at every zoom
      // level, so a cluster only ever breaks apart once its markers are
      // actually spread out on screen — bounding how many icons render at once.
      spiderfyOnMaxZoom: true,
      iconCreateFunction: clusterIcon
    })

    // Markers are kept in the page for the visible part of the map plus a
    // margin. The plugin's own (a whole screen on every side, refreshed when
    // the map stops) meant nine screens of markers; a third of a screen is
    // enough when it's also refreshed while moving.
    const internals = clusterGroup as unknown as {
      _getExpandedVisibleBounds: () => L.LatLngBounds
      _moveEnd: () => void
    }
    internals._getExpandedVisibleBounds = () => map.getBounds().pad(MARGIN)
    let shownAt = map.getCenter()
    const follow = (): void => {
      const c = map.getCenter()
      const b = map.getBounds()
      const far =
        Math.abs(c.lat - shownAt.lat) > (b.getNorth() - b.getSouth()) * STEP ||
        Math.abs(c.lng - shownAt.lng) > (b.getEast() - b.getWest()) * STEP
      if (!far || (map as unknown as { _animatingZoom?: boolean })._animatingZoom) return
      shownAt = c
      internals._moveEnd()
    }
    const settled = (): void => void (shownAt = map.getCenter())
    map.on('move', follow)
    map.on('moveend', settled)

    clusterRef.current = clusterGroup
    trackedRef.current = new Map()
    map.addLayer(clusterGroup)

    return () => {
      map.off('move', follow)
      map.off('moveend', settled)
      map.removeLayer(clusterGroup)
      clusterRef.current = null
      trackedRef.current = new Map()
    }
  }, [map])

  // Category filter: lazily construct markers for label ids becoming visible
  // for the first time, and fully dispose (not just hide) markers for label
  // ids becoming invisible — keeps the live marker set bounded by "categories
  // explored this session" rather than "every point on the whole map".
  // Batched via addLayers()/removeLayers(): a single-marker call per point
  // forces MarkerClusterGroup to redo its whole cluster tree per call, which
  // was the original source of map-wide lag/freeze when toggling a category
  // or farm target added/removed hundreds-to-thousands of markers at once.
  useEffect(() => {
    const clusterGroup = clusterRef.current
    if (!clusterGroup) return
    const tracked = trackedRef.current
    const toAdd: ClusterableMarker[] = []
    const toRemove: ClusterableMarker[] = []

    for (const labelId of visibleLabelIds) {
      const labelPoints = pointsByLabel.get(labelId)
      if (!labelPoints) continue
      const restriction = restrictToPointIds?.labelIds.has(labelId) ? restrictToPointIds.pointIds : null
      const label = labelsById.get(labelId)
      for (const point of labelPoints) {
        if (restriction && !restriction.has(point.id)) continue
        const floorInfo = getFloorInfo(point, floorOrdinals)
        if (selectedFloor !== null && floorInfo.ordinal !== null && floorInfo.ordinal !== selectedFloor) continue
        if (tracked.has(point.id)) continue
        const [px, py] = gameToPixel(point.x_pos, point.y_pos, origin)
        const isCollected = collected.has(point.id)
        const marker: ClusterableMarker = L.marker(pixelToLatLng(px, py), {
          icon: getMarkerIcon(label, isCollected, floorInfo),
          title: floorInfo.label ? `${label?.name ?? ''} · ${floorInfo.label}` : label?.name ?? ''
        })
        marker.clusterMeta = { iconUrl: label?.icon ?? '' }
        marker.on('click', () => onSelectRef.current(point))
        marker.on('contextmenu', (e) => {
          L.DomEvent.preventDefault(e.originalEvent)
          onToggleRef.current(point.id)
        })
        tracked.set(point.id, { marker, labelId, collected: isCollected, floorInfo })
        toAdd.push(marker)
      }
    }

    // Points no longer in the data (region mode narrows it to one region):
    // their markers go too, even if the category stays on.
    const present = new Set<number>()
    for (const labelId of visibleLabelIds) for (const p of pointsByLabel.get(labelId) ?? []) present.add(p.id)

    for (const [pointId, entry] of tracked) {
      const stillVisible = visibleLabelIds.has(entry.labelId) && present.has(pointId)
      const restriction = restrictToPointIds?.labelIds.has(entry.labelId) ? restrictToPointIds.pointIds : null
      const stillInRestriction = !restriction || restriction.has(pointId)
      const stillFloorMatches =
        selectedFloor === null || entry.floorInfo.ordinal === null || entry.floorInfo.ordinal === selectedFloor
      if (!stillVisible || !stillInRestriction || !stillFloorMatches) {
        toRemove.push(entry.marker)
        tracked.delete(pointId)
      }
    }

    if (toAdd.length) clusterGroup.addLayers(toAdd)
    if (toRemove.length) clusterGroup.removeLayers(toRemove)
  }, [visibleLabelIds, pointsByLabel, labelsById, origin, collected, restrictToPointIds, floorOrdinals, selectedFloor])

  // Collected state: swap the icon only on the marker(s) that actually changed.
  // Bounded by currently-tracked (visible-this-session) markers, not the full dataset.
  useEffect(() => {
    for (const [pointId, entry] of trackedRef.current) {
      const isCollected = collected.has(pointId)
      if (isCollected !== entry.collected) {
        entry.marker.setIcon(getMarkerIcon(labelsById.get(entry.labelId), isCollected, entry.floorInfo))
        entry.collected = isCollected
      }
    }
  }, [collected, labelsById])

  return null
}
