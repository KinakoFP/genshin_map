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
import { RouteLayer } from './RouteLayer'
import { FlyToController, type FlyTarget } from './FlyToController'
import type { MapData } from '../hooks/useMapData'
import type { MapPoint } from '../../../shared/mapTypes'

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
  onMapReady
}: {
  mapData: MapData
  visibleLabelIds: Set<number>
  collected: Set<number>
  onToggleCollected: (pointId: number) => void
  flyTarget: FlyTarget
  /** The active farming tour's current group, if any — see useRouteTour. */
  currentTourGroup: { labelId: number; points: MapPoint[] } | null
  floorOrdinals: Map<number, number[]>
  /** See FloorSelector.tsx — null shows every floor at once. */
  selectedFloor: number | null
  onMapReady?: (map: L.Map, contentBounds: [LatLngPair, LatLngPair]) => void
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
        ? { labelId: currentTourGroup.labelId, pointIds: new Set(currentTourGroup.points.map((p) => p.id)) }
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
      <MarkerLayer
        points={mapData.points}
        labelTree={mapData.labelTree}
        origin={origin}
        visibleLabelIds={visibleLabelIds}
        collected={collected}
        onToggleCollected={onToggleCollected}
        restrictToPointIds={restrictToPointIds}
        floorOrdinals={floorOrdinals}
        selectedFloor={selectedFloor}
      />
      <RouteLayer stops={routeStops} />
    </MapContainer>
  )
}
