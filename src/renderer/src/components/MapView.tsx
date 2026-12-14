import { useEffect, useMemo, useState } from 'react'
import { MapContainer, useMap } from 'react-leaflet'
import L from 'leaflet'
import {
  gameToPixel,
  getContentBounds,
  getEffectiveOrigin,
  getPyramidContentBounds,
  pixelToLatLng,
  type LatLngPair
} from '../lib/coordTransform'
import { SliceTileLayer } from './SliceTileLayer'
import { PyramidTileLayer } from './PyramidTileLayer'
import { MarkerLayer } from './MarkerLayer'
import { PointPopup } from './PointPopup'
import { centroid } from '../lib/routeGrouping'

/** HoYoLAB label ids: 2 = Statue des Sept, 3 = Point de téléportation. */
const TELEPORT_LABEL_IDS = [2, 3]
/** Beyond this (game units, ~a long glide) a waypoint isn't a useful start. */
const MAX_TELEPORT_DISTANCE = 1500
import { RouteLayer } from './RouteLayer'
import { QuestLayer, type QuestMarker } from './QuestLayer'
import { ChainLayer } from './ChainLayer'
import { FlyToController, type FlyTarget } from './FlyToController'
import type { MapData } from '../hooks/useMapData'
import type { MapLabelNode, MapPoint } from '../../../shared/mapTypes'

/** Hands the Leaflet map instance (and its content bounds) up to App, so the
 *  floating zoom rail / reset-view button — which live outside the Leaflet
 *  pane, as independently positioned chrome — can drive real map zoom/pan. */
function MapReadyNotifier({
  contentBounds,
  onMapReady
}: {
  contentBounds: [LatLngPair, LatLngPair]
  onMapReady?: (map: L.Map, contentBounds: [LatLngPair, LatLngPair]) => void
}): null {
  const map = useMap()

  useEffect(() => {
    onMapReady?.(map, contentBounds)
  }, [map, contentBounds, onMapReady])

  return null
}

export function MapView({
  mapData,
  visibleLabelIds,
  collected,
  onToggleCollected,
  flyTarget,
  currentTourGroup,
  floorOrdinals,
  selectedFloor,
  onMapReady,
  questPins = [],
  onOpenQuest,
  chainLinks = [],
  minimap = false
}: {
  mapData: MapData
  visibleLabelIds: Set<number>
  collected: Set<number>
  onToggleCollected: (pointId: number) => void
  flyTarget: FlyTarget
  /** The active farming tour's current group, if any — see useRouteTour. */
  currentTourGroup: { labelIds: Set<number>; points: MapPoint[]; upcoming?: MapPoint[][]; lockLast?: boolean } | null
  floorOrdinals: Map<number, number[]>
  /** See FloorSelector.tsx — null shows every floor at once. */
  selectedFloor: number | null
  onMapReady?: (map: L.Map, contentBounds: [LatLngPair, LatLngPair]) => void
  /** Quest starts to show (Quêtes tab), in game coordinates. */
  questPins?: { questId: number; point: MapPoint; name: string; type: QuestMarker['type']; selected: boolean }[]
  onOpenQuest?: (questId: number) => void
  /** Puzzle pieces tied to their lock, in game coordinates (Explo tab). */
  chainLinks?: { from: MapPoint; to: MapPoint; done: boolean }[]
  /** Mini-map: the point sheet fills the small window instead of a popup. */
  minimap?: boolean
}) {
  const { detail, detail_v2 } = mapData.mapInfo
  const usePyramid = !!detail_v2?.map_version
  // Fit to the map's real tile content rather than a fixed center/zoom — small
  // sub-maps declare a padded canvas that's mostly empty, so a fixed zoom
  // leaves them looking tiny and off-center with dead space around them.
  // Memoized: MapReadyNotifier's effect depends on this by reference, so a
  // fresh array every render (even with identical values) would re-fire the
  // effect -> setState in App -> re-render -> new array -> infinite loop.
  const contentBounds = useMemo(
    () => (usePyramid && detail_v2 ? getPyramidContentBounds(detail_v2) : getContentBounds(detail!)),
    [usePyramid, detail_v2, detail]
  )
  // Memoized for the same reason as contentBounds above: MarkerLayer's and
  // RouteLayer's effects depend on this by reference, so an unmemoized fresh
  // array here would rebuild every visible marker (and re-attach RouteLayer's
  // listeners) on any unrelated re-render of MapView, not just on real map changes.
  const origin = useMemo(() => getEffectiveOrigin(mapData.mapInfo), [mapData.mapInfo])

  const restrictToPointIds = useMemo(
    () =>
      currentTourGroup
        ? { labelIds: currentTourGroup.labelIds, pointIds: new Set(currentTourGroup.points.map((p) => p.id)) }
        : null,
    [currentTourGroup]
  )
  const routeStops = useMemo(
    () =>
      currentTourGroup?.points.map((p) => {
        const [px, py] = gameToPixel(p.x_pos, p.y_pos, origin)
        const [lat, lng] = pixelToLatLng(px, py)
        return { id: p.id, lat, lng }
      }) ?? null,
    [currentTourGroup, origin]
  )

  // Where the next groups are (their centre), previewed faintly by RouteLayer.
  const routeUpcoming = useMemo(
    () =>
      currentTourGroup?.upcoming?.map((group) => {
        const c = centroid(group)
        const [px, py] = gameToPixel(c.x, c.y, origin)
        const [lat, lng] = pixelToLatLng(px, py)
        return { lat, lng, count: group.length }
      }) ?? [],
    [currentTourGroup, origin]
  )

  const questMarkers = useMemo<QuestMarker[]>(
    () =>
      questPins.map(({ questId, point, name, type, selected }) => {
        const [px, py] = gameToPixel(point.x_pos, point.y_pos, origin)
        const [lat, lng] = pixelToLatLng(px, py)
        return { questId, pointId: point.id, lat, lng, name, type, selected }
      }),
    [questPins, origin]
  )

  const chainLines = useMemo(() => {
    const at = (p: MapPoint): [number, number] => {
      const [px, py] = gameToPixel(p.x_pos, p.y_pos, origin)
      return pixelToLatLng(px, py)
    }
    return chainLinks.map((l) => ({ from: at(l.from), to: at(l.to), done: l.done }))
  }, [chainLinks, origin])

  // Teleport waypoints + Statues of the Seven (label ids are the same on every map).
  const teleports = useMemo(
    () => mapData.points.filter((p) => TELEPORT_LABEL_IDS.includes(p.label_id)),
    [mapData.points]
  )
  const routeAnchor = useMemo(() => {
    if (!currentTourGroup || teleports.length === 0) return null
    const c = centroid(currentTourGroup.points)
    let best: MapPoint | null = null
    let bestDist = MAX_TELEPORT_DISTANCE
    for (const t of teleports) {
      const d = Math.hypot(t.x_pos - c.x, t.y_pos - c.y)
      if (d < bestDist) {
        bestDist = d
        best = t
      }
    }
    if (!best) return null
    const [px, py] = gameToPixel(best.x_pos, best.y_pos, origin)
    const [lat, lng] = pixelToLatLng(px, py)
    return { lat, lng, name: best.label_id === 2 ? 'Statue des Sept' : 'Point de téléportation' }
  }, [currentTourGroup, teleports, origin])

  const [selectedPoint, setSelectedPoint] = useState<MapPoint | null>(null)
  const labelsById = useMemo(() => {
    const byId = new Map<number, MapLabelNode>()
    const visit = (nodes: MapLabelNode[]): void =>
      nodes.forEach((n) => {
        byId.set(n.id, n)
        visit(n.children)
      })
    visit(mapData.labelTree)
    return byId
  }, [mapData.labelTree])
  // Close the popup when its category gets hidden.
  useEffect(() => {
    if (selectedPoint && !visibleLabelIds.has(selectedPoint.label_id)) setSelectedPoint(null)
  }, [selectedPoint, visibleLabelIds])

  const [tileOverrides, setTileOverrides] = useState<Record<string, string>>({})
  useEffect(() => {
    let cancelled = false
    setTileOverrides({})
    // Only the legacy single-resolution layer needs these — the pyramid tiles are current.
    if (usePyramid) return
    window.api.getTileOverrides(mapData.mapInfo.id).then((overrides) => {
      if (!cancelled) setTileOverrides(overrides)
    })
    return () => {
      cancelled = true
    }
  }, [mapData.mapInfo.id, usePyramid])

  return (
    <MapContainer
      crs={L.CRS.Simple}
      bounds={contentBounds}
      boundsOptions={{ padding: [24, 24] }}
      minZoom={-4}
      maxZoom={4}
      zoomControl={false}
      attributionControl={false}
      className="map-container"
    >
      <MapReadyNotifier contentBounds={contentBounds} onMapReady={onMapReady} />
      <FlyToController target={flyTarget} />
      {usePyramid && detail_v2 ? (
        <PyramidTileLayer mapId={mapData.mapInfo.id} pyramid={detail_v2} />
      ) : (
        detail && <SliceTileLayer detail={detail} overrides={tileOverrides} />
      )}
      {chainLines.length > 0 && <ChainLayer links={chainLines} />}
      <MarkerLayer
        points={mapData.points}
        labelTree={mapData.labelTree}
        origin={origin}
        visibleLabelIds={visibleLabelIds}
        collected={collected}
        onToggleCollected={onToggleCollected}
        onSelectPoint={setSelectedPoint}
        restrictToPointIds={restrictToPointIds}
        floorOrdinals={floorOrdinals}
        selectedFloor={selectedFloor}
      />
      <RouteLayer
        stops={routeStops}
        anchor={routeAnchor}
        upcoming={routeUpcoming}
        keepLast={!!currentTourGroup?.lockLast}
      />
      {questPins.length > 0 && onOpenQuest && <QuestLayer markers={questMarkers} onOpen={onOpenQuest} />}
      {selectedPoint && (
        <PointPopup
          mapId={mapData.mapInfo.id}
          point={selectedPoint}
          label={labelsById.get(selectedPoint.label_id)}
          origin={origin}
          collected={collected.has(selectedPoint.id)}
          onToggleCollected={onToggleCollected}
          onClose={() => setSelectedPoint(null)}
          docked={minimap}
        />
      )}
    </MapContainer>
  )
}
