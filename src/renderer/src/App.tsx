import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type L from 'leaflet'
import { useMapData, LANG, type MapData } from './hooks/useMapData'
import { useCollectedState } from './hooks/useCollectedState'
import { useRouteTour } from './hooks/useRouteTour'
import { CHARACTERS, refreshCharacterData, useCharacterDataVersion } from './data/characterStore'
import { useAllMapsData } from './hooks/useAllMapsData'
import { numberSetCodec, usePersistentState } from './hooks/usePersistentState'
import { MapView } from './components/MapView'
import { CategorySidebar } from './components/CategorySidebar'
import { StatusBar } from './components/StatusBar'
import { ToolRail } from './components/ToolRail'
import { CharacterMaterialsPanel } from './components/CharacterMaterialsPanel'
import { AttributionChip } from './components/AttributionChip'
import { RouteTourPanel } from './components/RouteTourPanel'
import { FloorSelector } from './components/FloorSelector'
import type { FlyTarget } from './components/FlyToController'
import { areaToBounds, getEffectiveOrigin, pointsToBounds, type LatLngPair } from './lib/coordTransform'
import { getAncestorIds, getFarmLabelIds } from './lib/characterMatch'
import { splitWorldBosses } from './lib/labelTreeTransform'
import { buildFloorOrdinals, getFloorInfo } from './lib/floors'
import type { CharacterEntry } from './data/charactersData'
import { TEYVAT_MAP_ID, type AreaLabel, type MapPoint } from '../../shared/mapTypes'

const EMPTY_POINTS: MapPoint[] = []
const ZERO_ORIGIN: [number, number] = [0, 0]

export default function App() {
  const characterDataVersion = useCharacterDataVersion() // re-render children when fresh character data lands
  useEffect(() => {
    void refreshCharacterData()
  }, [])
  const [currentMapId, setCurrentMapId] = usePersistentState('mapId', TEYVAT_MAP_ID)
  const { data, loading, error, refresh } = useMapData(currentMapId)
  const { collected, toggle, resetLabels } = useCollectedState()
  const [visibleLabelIds, setVisibleLabelIds] = usePersistentState<Set<number>>('visibleLabels', new Set(), numberSetCodec)
  const [opacity, setOpacity] = usePersistentState('opacity', 1)
  const [contrast, setContrast] = usePersistentState('contrast', 50)
  const [interactive, setInteractive] = useState(true)
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentState('sidebarCollapsed', false)
  const [flyTarget, setFlyTarget] = useState<FlyTarget>(null)
  // Only the name is stored; the entry is looked up again so it picks up refreshed character data.
  const [selectedCharacterName, setSelectedCharacterName] = usePersistentState<string | null>('character', null)
  const selectedCharacter = useMemo(
    () => (selectedCharacterName ? (CHARACTERS.find((c) => c.name === selectedCharacterName) ?? null) : null),
    // CHARACTERS is mutated in place when fresh data lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedCharacterName, characterDataVersion]
  )
  const setSelectedCharacter = useCallback(
    (c: CharacterEntry | null) => setSelectedCharacterName(c?.name ?? null),
    [setSelectedCharacterName]
  )
  const [expandRequest, setExpandRequest] = useState<{ ids: number[] } | null>(null)
  const [pendingCharacter, setPendingCharacter] = useState<CharacterEntry | null>(null)
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null)
  const [contentBounds, setContentBounds] = useState<[LatLngPair, LatLngPair] | null>(null)
  // An area the user picked whose bounds live on a different map (its
  // `map_id`) than the one active when they picked it — e.g. selecting
  // "Mondstadt" while on Enkanomiya. Resolved once that map's own data has
  // actually loaded (see the effect below); see also handleSelectRegion.
  const [pendingArea, setPendingArea] = useState<AreaLabel | null>(null)
  // A label the user located that has no points on the current map — see
  // handleLocateLabel — resolved once the target map (chosen from
  // globalPointsByLabel) has actually loaded.
  const [pendingLocate, setPendingLocate] = useState<{ mapId: number; labelId: number } | null>(null)
  // null = every floor shown at once (default); see FloorSelector.tsx.
  const [selectedFloor, setSelectedFloor] = useState<number | null>(null)

  // Every map's points (Teyvat + every sub-map), loaded in the background —
  // lets the sidebar count and locate labels game-wide instead of only on
  // whichever map is currently open. See hooks/useAllMapsData.ts.
  const { pointsByLabel: globalPointsByLabel } = useAllMapsData()

  useEffect(() => window.api.onFocusChange(setInteractive), [])

  // Mini-map (Alt+M or the rail button): under Tauri the window itself shrinks
  // to a corner square (src-tauri/src/overlay.rs) and reports back here; the
  // renderer drops every panel but the map and a compact route strip.
  const [minimap, setMinimap] = useState(false)
  useEffect(() => window.api.onMinimapChange(setMinimap), [])
  const toggleMinimap = useCallback(() => {
    setMinimap((cur) => {
      window.api.setMinimapMode(!cur)
      return !cur
    })
  }, [])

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
  const displayLabelTree = useMemo(
    () => (data ? splitWorldBosses(data.labelTree) : []),
    // World bosses are derived from character data too (lib/farmSources.ts).
    [data, characterDataVersion]
  )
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

  // Distinct floor numbers actually present among the currently checked
  // categories — drives which tabs FloorSelector shows, and stays empty
  // (hiding the selector) for categories with no multi-floor structures.
  const visibleFloors = useMemo(() => {
    const set = new Set<number>()
    for (const point of routePoints) {
      if (!visibleLabelIds.has(point.label_id)) continue
      const ordinal = getFloorInfo(point, floorOrdinals).ordinal
      if (ordinal !== null) set.add(ordinal)
    }
    return [...set].sort((a, b) => a - b)
  }, [routePoints, visibleLabelIds, floorOrdinals])

  // Drop the floor filter once it no longer applies — switching maps,
  // clearing categories, or unchecking the last category that had that floor.
  useEffect(() => {
    if (selectedFloor !== null && !visibleFloors.includes(selectedFloor)) setSelectedFloor(null)
  }, [selectedFloor, visibleFloors])

  const handleReturnToTeyvatRef = useRef<() => void>(() => {})
  const routeTour = useRouteTour({
    points: routePoints,
    origin: routeOrigin,
    collected,
    mapInstance,
    floorOrdinals
  })
  const currentTourGroup = useMemo(
    () =>
      routeTour.activeLabelIds.length > 0 && routeTour.currentGroupPoints
        ? { labelIds: new Set(routeTour.activeLabelIds), points: routeTour.currentGroupPoints }
        : null,
    [routeTour.activeLabelIds, routeTour.currentGroupPoints]
  )

  // After the window resizes, re-measure Leaflet and frame the current patch.
  const tourGroupRef = useRef(currentTourGroup)
  tourGroupRef.current = currentTourGroup
  useEffect(() => {
    if (!mapInstance) return
    const t = setTimeout(() => {
      mapInstance.invalidateSize()
      const group = tourGroupRef.current
      if (minimap && group && data) {
        const bounds = pointsToBounds(group.points, getEffectiveOrigin(data.mapInfo))
        if (bounds) mapInstance.flyToBounds(bounds, { padding: [30, 30], maxZoom: 2, duration: 0.5 })
      }
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimap, mapInstance])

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

  // Same pattern as pendingCharacter above: picking a region that lives on a
  // different map (e.g. Mondstadt while on Enkanomiya, or vice versa) first
  // switches to that area's own map, then flies there once its data loads.
  useEffect(() => {
    if (pendingArea && currentMapId === pendingArea.map_id && data && data.mapInfo.id === pendingArea.map_id) {
      setFlyTarget({ bounds: areaToBounds(pendingArea, getEffectiveOrigin(data.mapInfo)) })
      setPendingArea(null)
    }
  }, [pendingArea, currentMapId, data])

  // Same pattern again, for handleLocateLabel's cross-map case: a label with
  // no points on the map that was active when it was clicked (e.g. a boss
  // only reachable inside Enkanomiya) switches map first, then flies once
  // that map's own data has loaded.
  useEffect(() => {
    if (pendingLocate && currentMapId === pendingLocate.mapId && data && data.mapInfo.id === pendingLocate.mapId) {
      const labelPoints = data.points.filter((p) => p.label_id === pendingLocate.labelId)
      const bounds = pointsToBounds(labelPoints, getEffectiveOrigin(data.mapInfo))
      if (bounds) setFlyTarget({ bounds })
      setPendingLocate(null)
    }
  }, [pendingLocate, currentMapId, data])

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

  /** From the ascension calculator: one tour through several materials,
   *  specialties capped at the quantity still needed. */
  const handleStartFarmRoute = useCallback(
    (labelIds: number[], targets: Record<number, number>) => {
      if (labelIds.length === 0) return
      if (currentMapId !== TEYVAT_MAP_ID) {
        handleReturnToTeyvatRef.current()
        return
      }
      setVisibleLabelIds((prev) => {
        const next = new Set(prev)
        labelIds.forEach((id) => next.add(id))
        return next
      })
      routeTour.start(labelIds, { targets })
    },
    [currentMapId, routeTour.start, setVisibleLabelIds]
  )

  // HoYoLAB's area list is global — every nation and every sub-map jump
  // point, each tagged with the map_id its bounds actually belong to (see
  // AreaLabel) — regardless of which map_id the list itself was fetched
  // for. So one handler covers every case: flying within the current map
  // (area.map_id matches), jumping from Teyvat into a sub-map, jumping back
  // from a sub-map to Teyvat, or even sub-map to sub-map.
  const handleSelectRegion = useCallback(
    (area: AreaLabel) => {
      if (!data) return
      if (area.map_id === currentMapId) {
        setFlyTarget({ bounds: areaToBounds(area, getEffectiveOrigin(data.mapInfo)) })
        return
      }
      routeTour.stop()
      setPendingArea(area)
      setCurrentMapId(area.map_id)
    },
    [data, currentMapId, routeTour.stop]
  )

  const handleReturnToTeyvat = useCallback(() => {
    resetToBaseView()
    setCurrentMapId(TEYVAT_MAP_ID)
  }, [resetToBaseView])
  handleReturnToTeyvatRef.current = handleReturnToTeyvat

  const handleLocateLabel = useCallback(
    (labelId: number) => {
      if (!data) return
      const localPoints = data.points.filter((p) => p.label_id === labelId)
      // Make sure locating actually shows something: if this category isn't
      // checked yet (or was only visible via a farm list scoped elsewhere),
      // turn it on so the marker(s) render once we get there.
      setVisibleLabelIds((prev) => (prev.has(labelId) ? prev : new Set(prev).add(labelId)))
      if (localPoints.length > 0) {
        const bounds = pointsToBounds(localPoints, getEffectiveOrigin(data.mapInfo))
        if (bounds) setFlyTarget({ bounds })
        return
      }
      // Nothing on the current map — e.g. a boss (like Yae Miko's) that only
      // spawns inside Enkanomiya while we're looking at Teyvat. Find which
      // other map actually has it and jump there.
      const elsewhere = globalPointsByLabel.get(labelId)
      if (!elsewhere || elsewhere.length === 0) return
      const countByMap = new Map<number, number>()
      for (const { mapId } of elsewhere) countByMap.set(mapId, (countByMap.get(mapId) ?? 0) + 1)
      const [targetMapId] = [...countByMap.entries()].sort((a, b) => b[1] - a[1])[0]
      setPendingLocate({ mapId: targetMapId, labelId })
      setCurrentMapId(targetMapId)
    },
    [data, globalPointsByLabel]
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
        <p className="state-message__title">Impossible de charger la carte</p>
        <p>Les données HoYoLAB n'ont pas pu être récupérées.</p>
        <p className="state-message__detail">{error}</p>
        <button className="btn-primary" onClick={refresh}>
          Réessayer
        </button>
      </div>
    )
  }

  return (
    <div className={`app${interactive ? '' : ' app--passthrough'}${minimap ? ' app--mini' : ''}`} style={bodyStyle}>
      {minimap && (
        <button className="mini-exit" onClick={toggleMinimap} title="Quitter la mini-carte (Alt+M)" aria-label="Quitter la mini-carte">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      <div className="app-map-layer" style={mapLayerStyle}>
        {!data && (
          <div className="state-message state-message--overlay">
            <span className="spinner" />
            <span>Chargement de la carte de Teyvat…</span>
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
            selectedFloor={selectedFloor}
            onMapReady={handleMapReady}
          />
        )}
      </div>
      <div className="app-map-vignette" />

      <StatusBar
        sidebarOpen={!sidebarCollapsed}
        onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
        interactive={interactive}
      />

      {data && (
        <CategorySidebar
          labelTree={displayLabelTree}
          globalPointsByLabel={globalPointsByLabel}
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
          onStartFarmRoute={handleStartFarmRoute}
          routeLabelIds={routeTour.activeLabelIds}
          routeLabelId={routeTour.activeLabelId}
          onToggleRoute={handleToggleRoute}
          mapName={data.mapInfo.name}
          areas={availableAreas}
          currentMapId={currentMapId}
          onSelectRegion={handleSelectRegion}
          isOnSubmap={currentMapId !== TEYVAT_MAP_ID}
          onReturnToTeyvat={handleReturnToTeyvat}
        />
      )}

      <div className="right-stack">
        {data && selectedCharacter && (
          <CharacterMaterialsPanel
            character={selectedCharacter}
            labelTree={displayLabelTree}
            globalPointsByLabel={globalPointsByLabel}
            collected={collected}
            visibleLabelIds={visibleLabelIds}
            onChangeVisible={setVisibleLabelIds}
            onLocateLabel={handleLocateLabel}
            onResetLabel={(ids) => resetLabels(ids, LANG, currentMapId)}
            routeLabelId={routeTour.activeLabelId}
            onToggleRoute={handleToggleRoute}
          />
        )}
        <FloorSelector floors={visibleFloors} selected={selectedFloor} onSelect={setSelectedFloor} />
      </div>

      <ToolRail
        map={mapInstance}
        contrast={contrast}
        onContrastChange={setContrast}
        opacity={opacity}
        onOpacityChange={setOpacity}
        onOpenTileFolder={handleOpenTileFolder}
        onResetZoom={handleResetZoom}
        onRefresh={refresh}
        loading={loading}
        minimap={minimap}
        onToggleMinimap={toggleMinimap}
      />
      <AttributionChip />

      {routeTour.activeLabelIds.length > 0 && (
        <RouteTourPanel
          labelTree={displayLabelTree}
          labelIds={routeTour.activeLabelIds}
          targets={routeTour.targets}
          routeAvailable={routeTour.routeAvailable}
          groupIndex={routeTour.groupIndex}
          groupCount={routeTour.groupCount}
          onPrev={routeTour.prev}
          onNext={routeTour.next}
          onStop={routeTour.stop}
        />
      )}
    </div>
  )
}
