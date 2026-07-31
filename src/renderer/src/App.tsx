import { useCallback, useEffect, useMemo, useState } from 'react'
import type L from 'leaflet'
import { useMapData, LANG, type MapData } from './hooks/useMapData'
import { useCollectedState } from './hooks/useCollectedState'
import { useRouteTour } from './hooks/useRouteTour'
import { MapView } from './components/MapView'
import { CategorySidebar } from './components/CategorySidebar'
import { CornerBrackets } from './components/CornerBrackets'
import { BrandEmblem } from './components/BrandEmblem'
import { SidebarCollapseHandle } from './components/SidebarCollapseHandle'
import { RightCluster } from './components/RightCluster'
import { ZoomRail } from './components/ZoomRail'
import { AttributionChip } from './components/AttributionChip'
import { WindowControls } from './components/WindowControls'
import { RouteTourPanel } from './components/RouteTourPanel'
import type { FlyTarget } from './components/FlyToController'
import { areaToBounds, getEffectiveOrigin, pointsToBounds, type LatLngPair } from './lib/coordTransform'
import { getAncestorIds, getFarmLabelIds } from './lib/characterMatch'
import { splitWorldBosses } from './lib/labelTreeTransform'
import { buildFloorOrdinals } from './lib/floors'
import type { CharacterEntry } from './data/charactersData'
import { TEYVAT_MAP_ID, type AreaLabel, type MapPoint } from '../../shared/mapTypes'

const EMPTY_POINTS: MapPoint[] = []
const ZERO_ORIGIN: [number, number] = [0, 0]

export default function App() {
  const [currentMapId, setCurrentMapId] = useState(TEYVAT_MAP_ID)
  const { data, loading, error, refresh } = useMapData(currentMapId)
  const { collected, toggle, resetLabels } = useCollectedState()
  const [visibleLabelIds, setVisibleLabelIds] = useState<Set<number>>(new Set())
  const [opacity, setOpacity] = useState(1)
  const [contrast, setContrast] = useState(50)
  const [interactive, setInteractive] = useState(true)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [flyTarget, setFlyTarget] = useState<FlyTarget>(null)
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterEntry | null>(null)
  const [expandRequest, setExpandRequest] = useState<{ ids: number[] } | null>(null)
  const [pendingCharacter, setPendingCharacter] = useState<CharacterEntry | null>(null)
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null)
  const [contentBounds, setContentBounds] = useState<[LatLngPair, LatLngPair] | null>(null)

  useEffect(() => window.api.onFocusChange(setInteractive), [])

  const bodyStyle = useMemo(() => ({ opacity }), [opacity])
  // At contrast=50 (default) this resolves to brightness(1) saturate(1) — a
  // no-op filter — so the map looks unchanged until the slider is touched.
  const mapLayerStyle = useMemo(
    () => ({ filter: `brightness(${(0.8 + contrast / 250).toFixed(2)}) saturate(${(0.9 + contrast / 500).toFixed(2)})` }),
    [contrast]
  )
  const availableAreas = data?.areas ?? []
  // HoYoLAB's own tree lumps world bosses in with common enemies under
  // "Ennemis" — this splits them into their own category client-side only.
  // Everything that reads the label tree (sidebar, character farm-list
  // matching/auto-expand) uses this version so they agree on where a boss lives.
  const displayLabelTree = useMemo(() => (data ? splitWorldBosses(data.labelTree) : []), [data])
  // Memoized so useRouteTour's internal callbacks (start/flyToGroup, and the
  // auto-advance effect that depends on them) don't get new identities every
  // render — same failure mode as the contentBounds/origin bugs fixed
  // earlier in MapView: an unmemoized array here would re-fire that effect
  // (and re-arm its advance timeout) on every unrelated App re-render.
  const routePoints = data?.points ?? EMPTY_POINTS
  const routeOrigin = useMemo(() => (data ? getEffectiveOrigin(data.mapInfo) : ZERO_ORIGIN), [data])

  // Built once from *every* point on the map, not just visible ones — a
  // structure's true floor count is intrinsic to it, independent of which
  // category happens to be checked right now. Used only to badge each
  // marker with its floor (see MarkerLayer/iconCache) and to keep farming
  // routes from chain-linking points that share x/y but sit on different
  // floors (see routeGrouping.ts) — every floor renders at once, nothing is
  // filtered by it. See lib/floors.ts.
  const floorOrdinals = useMemo(() => buildFloorOrdinals(routePoints), [routePoints])

  const routeTour = useRouteTour({
    points: routePoints,
    origin: routeOrigin,
    collected,
    mapInstance,
    floorOrdinals
  })
  const currentTourGroup = useMemo(
    () =>
      routeTour.activeLabelId !== null && routeTour.currentGroupPoints
        ? { labelId: routeTour.activeLabelId, points: routeTour.currentGroupPoints }
        : null,
    [routeTour.activeLabelId, routeTour.currentGroupPoints]
  )

  const handleMapReady = useCallback((map: L.Map, bounds: [LatLngPair, LatLngPair]) => {
    setMapInstance(map)
    setContentBounds(bounds)
  }, [])

  const handleResetZoom = useCallback(() => {
    if (mapInstance && contentBounds) mapInstance.flyToBounds(contentBounds, { padding: [24, 24], duration: 0.6 })
  }, [mapInstance, contentBounds])

  const applyCharacterFarmList = useCallback(
    (character: CharacterEntry, mapData: MapData) => {
      const farmIds = getFarmLabelIds(character, displayLabelTree)
      setVisibleLabelIds(new Set(farmIds))
      const ancestors = farmIds.flatMap((id) => getAncestorIds(id, displayLabelTree))
      setExpandRequest({ ids: [...farmIds, ...ancestors] })
      if (farmIds.length > 0) {
        const specialtyPoints = mapData.points.filter((p) => p.label_id === farmIds[0])
        const bounds = pointsToBounds(specialtyPoints, getEffectiveOrigin(mapData.mapInfo))
        if (bounds) setFlyTarget({ bounds })
      }
    },
    [displayLabelTree]
  )

  // Materials only exist on the main Teyvat map, so applying a character's farm
  // list while viewing a sub-map (Enkanomiya...) first jumps back, then waits
  // for that map's data before selecting categories.
  useEffect(() => {
    if (pendingCharacter && currentMapId === TEYVAT_MAP_ID && data && data.mapInfo.id === TEYVAT_MAP_ID) {
      applyCharacterFarmList(pendingCharacter, data)
      setPendingCharacter(null)
    }
  }, [pendingCharacter, currentMapId, data, applyCharacterFarmList])

  const resetToBaseView = useCallback(() => {
    setVisibleLabelIds(new Set())
    setExpandRequest(null)
    setFlyTarget(null)
    routeTour.stop()
  }, [routeTour.stop])

  const handleToggleRoute = useCallback(
    (labelId: number) => {
      if (routeTour.activeLabelId === labelId) {
        routeTour.stop()
      } else {
        routeTour.start(labelId)
      }
      setVisibleLabelIds((prev) => {
        if (prev.has(labelId)) return prev
        const next = new Set(prev)
        next.add(labelId)
        return next
      })
    },
    [routeTour.activeLabelId, routeTour.start, routeTour.stop]
  )

  const handleSelectRegion = useCallback(
    (area: AreaLabel) => {
      if (!data) return
      setFlyTarget({ bounds: areaToBounds(area, getEffectiveOrigin(data.mapInfo)) })
    },
    [data]
  )

  const handleSwitchMap = useCallback(
    (mapId: number) => {
      resetToBaseView()
      setCurrentMapId(mapId)
    },
    [resetToBaseView]
  )

  const handleReturnToTeyvat = useCallback(() => {
    resetToBaseView()
    setCurrentMapId(TEYVAT_MAP_ID)
  }, [resetToBaseView])

  const handleLocateLabel = useCallback(
    (labelId: number) => {
      if (!data) return
      const labelPoints = data.points.filter((p) => p.label_id === labelId)
      const bounds = pointsToBounds(labelPoints, getEffectiveOrigin(data.mapInfo))
      if (bounds) setFlyTarget({ bounds })
    },
    [data]
  )

  const handleSelectCharacter = useCallback(
    (character: CharacterEntry) => {
      setSelectedCharacter(character)
      if (currentMapId !== TEYVAT_MAP_ID) {
        setPendingCharacter(character)
        resetToBaseView()
        setCurrentMapId(TEYVAT_MAP_ID)
        return
      }
      if (!data) return
      applyCharacterFarmList(character, data)
    },
    [currentMapId, data, applyCharacterFarmList, resetToBaseView]
  )

  const handleClearCharacter = useCallback(() => {
    setSelectedCharacter(null)
    setVisibleLabelIds(new Set())
    setExpandRequest(null)
    routeTour.stop()
  }, [routeTour.stop])

  const handleOpenTileFolder = useCallback(() => {
    window.api.openTileOverridesDir(currentMapId)
  }, [currentMapId])

  if (error) {
    return (
      <div className="state-message">
        <p>Erreur de chargement des données HoYoLAB</p>
        <p className="state-message__detail">{error}</p>
        <button className="btn-primary" onClick={refresh}>
          Réessayer
        </button>
      </div>
    )
  }

  return (
    <div className={`app${interactive ? '' : ' app--passthrough'}`} style={bodyStyle}>
      <div className="app-map-layer" style={mapLayerStyle}>
        {!data && (
          <div className="state-message state-message--overlay">
            <span className="spinner" />
            Chargement de la carte de Teyvat…
          </div>
        )}
        {data && (
          <MapView
            key={data.mapInfo.id}
            mapData={data}
            visibleLabelIds={visibleLabelIds}
            collected={collected}
            onToggleCollected={toggle}
            flyTarget={flyTarget}
            currentTourGroup={currentTourGroup}
            floorOrdinals={floorOrdinals}
            onMapReady={handleMapReady}
          />
        )}
      </div>
      <div className="app-map-glow" />
      <div className="app-map-vignette" />
      <div className="app-drag-region" />

      <CornerBrackets />
      <WindowControls />
      <BrandEmblem />

      <SidebarCollapseHandle collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed((v) => !v)} />
      {data && (
        <CategorySidebar
          labelTree={displayLabelTree}
          points={data.points}
          collected={collected}
          visibleLabelIds={visibleLabelIds}
          onChangeVisible={setVisibleLabelIds}
          onResetLabels={(ids) => resetLabels(ids, LANG, currentMapId)}
          onLocateLabel={handleLocateLabel}
          collapsed={sidebarCollapsed}
          expandRequest={expandRequest}
          selectedCharacter={selectedCharacter}
          onSelectCharacter={handleSelectCharacter}
          onClearCharacter={handleClearCharacter}
          routeLabelId={routeTour.activeLabelId}
          onToggleRoute={handleToggleRoute}
        />
      )}

      {routeTour.activeLabelId !== null && (
        <RouteTourPanel
          labelTree={displayLabelTree}
          labelId={routeTour.activeLabelId}
          groupIndex={routeTour.groupIndex}
          groupCount={routeTour.groupCount}
          onPrev={routeTour.prev}
          onNext={routeTour.next}
          onStop={routeTour.stop}
        />
      )}

      <RightCluster
        areas={availableAreas}
        onSelectRegion={handleSelectRegion}
        onSwitchMap={handleSwitchMap}
        isOnSubmap={currentMapId !== TEYVAT_MAP_ID}
        onReturnToTeyvat={handleReturnToTeyvat}
        interactive={interactive}
        contrast={contrast}
        onContrastChange={setContrast}
        opacity={opacity}
        onOpacityChange={setOpacity}
        onOpenTileFolder={handleOpenTileFolder}
        onResetZoom={handleResetZoom}
        onRefresh={refresh}
        loading={loading}
      />

      <ZoomRail map={mapInstance} />
      <AttributionChip />
    </div>
  )
}
