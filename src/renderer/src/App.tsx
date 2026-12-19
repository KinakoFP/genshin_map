import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type L from 'leaflet'
import { useMapData, LANG, type MapData } from './hooks/useMapData'
import { useCollectedState } from './hooks/useCollectedState'
import { useRouteTour } from './hooks/useRouteTour'
import { CHARACTERS, refreshCharacterData, useCharacterDataVersion } from './data/characterStore'
import { refreshTalentGuides, useTalentGuidesVersion } from './data/talentPriorityStore'
import { useAllMapsData } from './hooks/useAllMapsData'
import { numberSetCodec, readPersisted, usePersistentState, writePersisted } from './hooks/usePersistentState'
import { MapView } from './components/MapView'
import { CategorySidebar } from './components/CategorySidebar'
import { StatusBar } from './components/StatusBar'
import { ToolRail } from './components/ToolRail'
import { CharacterMaterialsPanel } from './components/CharacterMaterialsPanel'
import { WeaponPanel } from './components/WeaponPanel'
import { AttributionChip } from './components/AttributionChip'
import { RouteTourPanel } from './components/RouteTourPanel'
import { RegionFarmPanel } from './components/RegionFarmPanel'
import { StoryBook } from './components/StoryBook'
import { Splash } from './components/Splash'
import { QuestPanel } from './components/QuestPanel'
import { useQuests } from './hooks/useQuests'
import { QUEST_LABEL_ID, type Quest } from './lib/quests'

/** Close enough to see where a quest starts, with its surroundings. */
const QUEST_ZOOM = 1
import { UpdateDialog } from './components/UpdateDialog'
import { NoticeDialog } from './components/NoticeDialog'
import { FloorSelector } from './components/FloorSelector'
import { MinimapDialog, type MinimapChoice } from './components/MinimapDialog'
import { characterTotalCost, farmRouteFor, type FarmRoute } from './lib/farmRoute'
import { mergeCosts } from './lib/characterCost'
import type { FlyTarget } from './components/FlyToController'
import {
  areaToBounds,
  gameToPixel,
  getEffectiveOrigin,
  pixelToLatLng,
  pointsToBounds,
  type LatLngPair
} from './lib/coordTransform'
import { TELEPORT_LABEL_IDS, teleportOptions } from './lib/teleport'
import type { GamepadStatus, MainAction, PanelName } from './api'
import {
  getAncestorIds,
  getFarmTargetLabels,
  getStandaloneWeaponLabelIds,
  getTeamFarmLabels
} from './lib/characterMatch'
import { splitWorldBosses } from './lib/labelTreeTransform'
import { buildFloorOrdinals, getFloorInfo } from './lib/floors'
import { DEFAULT_REGION_ROOTS } from './lib/regionZones'
import { CHAIN_KINDS, buildChains } from './lib/explore'
import { ExplorePanel } from './components/ExplorePanel'
import { ShowcasePanel } from './components/ShowcasePanel'
import { PadNavigator, type PadMapActions } from './components/PadNavigator'
import { PadReticle } from './components/PadReticle'
import { useDetached } from './components/PanelFrame'
import { padAim, padIndex } from './lib/padAim'
import { DailyPlan } from './components/DailyPlan'
import { PrimoCalculator } from './components/PrimoCalculator'
import { useWishImport, WishesPanel } from './components/WishesPanel'
import { CodesPanel } from './components/CodesPanel'
import { dayKey } from './lib/dailyPlan'
import type { CharacterEntry } from './data/charactersData'
import type { WeaponEntry } from '../../shared/characterTypes'
import { TEYVAT_MAP_ID, type AreaLabel, type MapLabelNode, type MapPoint, type MapZone } from '../../shared/mapTypes'

const EMPTY_POINTS: MapPoint[] = []
const EMPTY_ZONES: MapZone[] = []

/** Earlier versions stored one character under 'character'. */
const legacyCharacter = readPersisted<string | null>('character')
const legacyTeam: string[] = legacyCharacter ? [legacyCharacter] : []
const ZERO_ORIGIN: [number, number] = [0, 0]

/** How long a closing panel takes to slide away (index.css float-out). */
const PANEL_LEAVE_MS = 160

/** « Mondstadt », « Nod-Krai »… → the key index.css draws a pattern for, or ''. */
const REGIONS = ['mondstadt', 'liyue', 'inazuma', 'sumeru', 'fontaine', 'natlan', 'nodkrai', 'snezhnaya']
function regionKey(name: string): string {
  const plain = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
  return REGIONS.find((r) => plain.includes(r)) ?? ''
}

export default function App() {
  const characterDataVersion = useCharacterDataVersion() // re-render children when fresh character data lands
  useTalentGuidesVersion() // team totals follow the talent priority once it lands
  useEffect(() => {
    void refreshCharacterData()
    void refreshTalentGuides()
  }, [])
  const [currentMapId, setCurrentMapId] = usePersistentState('mapId', TEYVAT_MAP_ID)
  const { data, loading, error, refresh } = useMapData(currentMapId)
  const { collected, toggle, collectMany, resetLabels } = useCollectedState()
  const [visibleLabelIds, setVisibleLabelIds] = usePersistentState<Set<number>>('visibleLabels', new Set(), numberSetCodec)
  const [opacity, setOpacity] = usePersistentState('opacity', 1)
  const [contrast, setContrast] = usePersistentState('contrast', 50)
  const [interactive, setInteractive] = useState(true)
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentState('sidebarCollapsed', false)
  const [flyTarget, setFlyTarget] = useState<FlyTarget>(null)
  // The characters being farmed for. Only names are stored; entries are looked
  // up again so they pick up refreshed character data. Seeded once from the
  // single-character key earlier versions saved.
  const [teamNames, setTeamNames] = usePersistentState<string[]>('team', legacyTeam)
  const team = useMemo(
    () => teamNames.map((n) => CHARACTERS.find((c) => c.name === n)).filter((c): c is CharacterEntry => !!c),
    // CHARACTERS is mutated in place when fresh data lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [teamNames, characterDataVersion]
  )
  // Weapons farmed on their own ("Farmer pour une arme"), by name.
  const [weaponNames, setWeaponNames] = usePersistentState<string[]>('weapons', [])
  /** Farm mode: characters and/or standalone weapons selected. */
  const farming = team.length > 0 || weaponNames.length > 0
  const [expandRequest, setExpandRequest] = useState<{ ids: number[] } | null>(null)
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
  const [pendingLocate, setPendingLocate] = useState<{ mapId: number; labelId?: number; pointIds?: number[] } | null>(
    null
  )
  // A farm route whose points are on another map: started once that map has loaded.
  const [pendingRoute, setPendingRoute] = useState<{
    mapId: number
    labelIds: number[]
    targets: Record<number, number>
  } | null>(null)
  // null = every floor shown at once (default); see FloorSelector.tsx.
  const [selectedFloor, setSelectedFloor] = useState<number | null>(null)

  // Every map's points (Teyvat + every sub-map), loaded in the background —
  // lets the sidebar count and locate labels game-wide instead of only on
  // whichever map is currently open. See hooks/useAllMapsData.ts.
  const { pointsByLabel: globalPointsByLabel, maps } = useAllMapsData()

  // Quest guide (Quêtes tab): loads once the tab is first opened.
  const [questTabOpen, setQuestTabOpen] = useState(false)
  const [openQuestId, setOpenQuestId] = useState<number | null>(null)
  const [questsOnMap, setQuestsOnMap] = usePersistentState('questsOnMap', false)
  const [visibleQuests, setVisibleQuests] = useState<Quest[]>([])

  useEffect(() => window.api.onFocusChange(setInteractive), [])

  // Mini-map (Alt+M or the rail button): under Tauri the window itself shrinks
  // to a small movable square (src-tauri/src/overlay.rs) and reports back
  // here; the renderer drops every panel but the map, a drag bar and the
  // route controls. Entering may first ask which route to follow (see
  // requestMinimap below).
  const [minimap, setMinimap] = useState(false)
  useEffect(() => window.api.onMinimapChange(setMinimap), [])
  const [minimapAsk, setMinimapAsk] = useState<FarmRoute | null>(null)
  const enterMinimap = useCallback(() => {
    setMinimapAsk(null)
    setMinimap(true)
    window.api.setMinimapMode(true)
  }, [])
  const exitMinimap = useCallback(() => {
    setMinimap(false)
    window.api.setMinimapMode(false)
  }, [])

  const bodyStyle = useMemo(() => ({ opacity }), [opacity])
  // No filter at all at contrast=50 (default): even a neutral one makes the
  // whole map go through an extra full-size image on every frame.
  const mapLayerStyle = useMemo(
    () => (contrast === 50 ? undefined : { filter: `brightness(${(0.8 + contrast / 250).toFixed(2)}) saturate(${(0.9 + contrast / 500).toFixed(2)})` }),
    [contrast]
  )
  const availableAreas = data?.areas ?? []
  // Every nation and sub-map region seen so far: Teyvat's list holds them all,
  // a sub-map's only its own, so the region picker keeps the longest one.
  const allAreasRef = useRef<AreaLabel[]>([])
  if (availableAreas.length > allAreasRef.current.length) allAreasRef.current = availableAreas
  const allAreas = allAreasRef.current

  const questState = useQuests({
    active: questTabOpen,
    questPoints: globalPointsByLabel.get(QUEST_LABEL_ID),
    areas: allAreas
  })
  const questById = useMemo(() => new Map(questState.quests.map((q) => [q.id, q])), [questState.quests])
  // Pins on the current map: the opened quest, plus (option) every quest
  // still to do that the filters keep.
  const questPins = useMemo(() => {
    if (!questTabOpen || !data) return []
    const shown = new Map<number, Quest>()
    if (questsOnMap) for (const q of visibleQuests) if (!questState.isDone(q)) shown.set(q.id, q)
    const open = openQuestId !== null ? questById.get(openQuestId) : undefined
    if (open) shown.set(open.id, open)
    const pins = []
    for (const q of shown.values())
      for (const id of q.pointIds) {
        const g = questState.pointsById.get(id)
        if (g && g.mapId === data.mapInfo.id)
          pins.push({ questId: q.id, point: g.point, name: q.name, type: q.type, selected: q.id === openQuestId })
      }
    return pins
  }, [questTabOpen, data, questsOnMap, visibleQuests, openQuestId, questById, questState])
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

  // Route: move to the next group by itself once this one is picked.
  // (Alt+arrow shortcuts are wired below, once routeTour exists.)
  const [routeAutoAdvance, setRouteAutoAdvance] = usePersistentState<boolean>('routeAutoAdvance', true)
  const routeTour = useRouteTour({
    points: routePoints,
    origin: routeOrigin,
    collected,
    mapInstance,
    floorOrdinals,
    autoAdvance: routeAutoAdvance
  })
  // Alt+→ / Alt+← / Alt+↓ from the game (main.rs): drive the route hands-free.
  const routeKeysRef = useRef({ routeTour, collectMany })
  routeKeysRef.current = { routeTour, collectMany }
  useEffect(
    () =>
      window.api.onRouteShortcut((action) => {
        const { routeTour: tour, collectMany: collect } = routeKeysRef.current
        if (tour.activeLabelIds.length === 0) return
        if (action === 'next') tour.next()
        else if (action === 'prev') tour.prev()
        else if (tour.currentGroupPoints) collect(tour.currentGroupPoints.map((p) => p.id))
      }),
    []
  )
  // Panels in windows of their own (PanelFrame.tsx).
  const detached = useDetached()
  // PlayStation controller (src-tauri/src/gamepad.rs), once PS is pressed:
  // PadNavigator gives each button its role, these are the ones on the map.
  const [gamepad, setGamepad] = useState<GamepadStatus | null>(null)
  const [gamepadEnabled, setGamepadEnabled] = usePersistentState('gamepadEnabled', true)
  useEffect(() => {
    window.api.setGamepadEnabled(gamepadEnabled)
  }, [gamepadEnabled])
  useEffect(() => {
    window.api.getGamepadStatus().then(setGamepad, () => {})
    return window.api.onGamepadStatus(setGamepad)
  }, [])
  // This window is the one driven (a detached panel may be instead).
  const padMode = !!gamepad?.mapMode && gamepad.window === 'main'
  const [padMenu, setPadMenu] = useState(false)
  const handlePadMenu = useCallback(
    (open: boolean) => {
      setPadMenu(open)
      if (padMode) window.api.setGamepadMenu(open)
    },
    [padMode]
  )
  // What ✕ and □ can act on: the route's current group, else every shown point.
  const padPoints = useMemo(() => {
    if (!padMode) return null
    return padIndex(
      routeTour.currentGroupPoints ?? routePoints.filter((p) => visibleLabelIds.has(p.label_id)),
      routeOrigin
    )
  }, [padMode, routeTour.currentGroupPoints, routePoints, visibleLabelIds, routeOrigin])
  const [openRequest, setOpenRequest] = useState<{ point: MapPoint } | null>(null)
  // Points collected with the controller, latest last: □ takes the last one
  // back when none is in reach (the route has already flown on).
  const padCollected = useRef<number[]>([])
  const padZoom = useRef<number | null>(null)
  const padAimNow = () => (mapInstance && padPoints ? padAim(mapInstance, padPoints, collected) : { next: null, done: null })
  const padMap: PadMapActions = {
    direction: (dir) => {
      const group = routeTour.currentGroupPoints
      if (dir === 'left') routeTour.prev()
      else if (dir === 'right') routeTour.next()
      else if (dir === 'down') {
        if (group) collectMany(group.map((p) => p.id))
      } else if (group && mapInstance && data) {
        const bounds = pointsToBounds(group, getEffectiveOrigin(data.mapInfo))
        if (bounds) mapInstance.flyToBounds(bounds, { padding: [40, 40], maxZoom: 2, duration: 0.5 })
      }
    },
    collect: () => {
      const target = padAimNow().next
      if (!target) return
      padCollected.current.push(target.point.id)
      toggle(target.point.id)
    },
    uncollect: () => {
      let id = padAimNow().done?.point.id
      while (id === undefined && padCollected.current.length) {
        const last = padCollected.current.pop()!
        if (collected.has(last)) id = last
      }
      if (id === undefined) return
      padCollected.current = padCollected.current.filter((p) => p !== id)
      toggle(id)
    },
    details: () => {
      const { next, done } = padAimNow()
      const target = next && done ? (next.dist <= done.dist ? next : done) : (next ?? done)
      if (!target) return false
      setOpenRequest({ point: target.point })
      return true
    },
    // Pressed again during the zoom animation (Leaflet ignores it then): added up for after.
    zoom: (by) => {
      if (!mapInstance) return
      const animating = !!(mapInstance as unknown as { _animatingZoom?: boolean })._animatingZoom
      const to = Math.min(mapInstance.getMaxZoom(), Math.max(mapInstance.getMinZoom(), (padZoom.current ?? mapInstance.getZoom()) + by))
      padZoom.current = to
      const go = (): void => {
        if (padZoom.current === null) return
        mapInstance.once('zoomend', () => (padZoom.current = null))
        if (padZoom.current !== mapInstance.getZoom()) mapInstance.setZoom(padZoom.current)
        else padZoom.current = null
      }
      if (!animating) go()
      else mapInstance.once('zoomend', () => {
        padZoom.current = to
        go()
      })
    },
    // Moved like a mouse drag: the map's pane only, once per frame. Going
    // through panBy would reload tiles and markers at every step.
    mover: {
      start: () => {
        mapInstance?.stop()
        mapInstance?.fire('movestart')
      },
      move: (dx, dy) => {
        const map = mapInstance as unknown as { _animatingZoom?: boolean; _rawPanBy: (by: L.Point) => void; fire: (e: string) => void } | null
        if (!map) return false
        if (map._animatingZoom) return
        map._rawPanBy({ x: dx, y: dy } as L.Point)
        map.fire('move')
      },
      end: () => void mapInstance?.fire('moveend')
    },
    showcase: () => {
      if (detached.panels.includes('showcase')) {
        window.api.focusPadWindow('panel-showcase')
        return false
      }
      if (minimap) exitMinimap()
      const opens = panel !== 'showcase'
      setPanel(opens ? 'showcase' : null)
      return opens
    },
    closePanels: () => setPanel(null)
  }

  const currentTourGroup = useMemo(
    () =>
      routeTour.activeLabelIds.length > 0 && routeTour.currentGroupPoints
        ? {
            labelIds: new Set(routeTour.activeLabelIds),
            points: routeTour.currentGroupPoints,
            upcoming: routeTour.upcomingGroups,
            lockLast: routeTour.lockLast
          }
        : null,
    [routeTour.activeLabelIds, routeTour.currentGroupPoints, routeTour.upcomingGroups, routeTour.lockLast]
  )

  // Where to teleport before the current group: the options that leave the
  // shortest walk; « autre téléporteur » cycles them (the best may be locked).
  const teleports = useMemo(() => routePoints.filter((p) => TELEPORT_LABEL_IDS.includes(p.label_id)), [routePoints])
  const teleportChoices = useMemo(
    () => (routeTour.currentGroupPoints ? teleportOptions(teleports, routeTour.currentGroupPoints) : []),
    [teleports, routeTour.currentGroupPoints]
  )
  const [teleportIndex, setTeleportIndex] = useState(0)
  useEffect(() => setTeleportIndex(0), [teleportChoices])
  const routeTeleport = teleportChoices[teleportIndex] ?? null
  const flyToTeleport = useCallback(() => {
    if (!mapInstance || !data || !routeTeleport) return
    const [px, py] = gameToPixel(routeTeleport.point.x_pos, routeTeleport.point.y_pos, getEffectiveOrigin(data.mapInfo))
    mapInstance.flyTo(pixelToLatLng(px, py), Math.max(mapInstance.getZoom(), 1), { duration: 0.6 })
  }, [mapInstance, data, routeTeleport])

  // Mini-map: keep the current group and the next one in frame, so you see
  // where to head without touching anything.
  const groupKey = currentTourGroup?.points[0]?.id
  useEffect(() => {
    if (!minimap || !mapInstance || !data || !currentTourGroup) return
    const ahead = currentTourGroup.upcoming?.[0] ?? []
    const bounds = pointsToBounds([...currentTourGroup.points, ...ahead], getEffectiveOrigin(data.mapInfo))
    if (!bounds) return
    const t = setTimeout(() => mapInstance.flyToBounds(bounds, { padding: [30, 30], maxZoom: 2, duration: 0.6 }), 900)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimap, mapInstance, groupKey])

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

  /**
   * Shows the farm spots of `characters` on the map (added to what's already
   * shown unless `replace`), opens them in the sidebar tree, and frames the
   * first one if it has points on the map being viewed — farm spots can sit
   * on any map, so nothing forces a jump back to Teyvat.
   */
  const showLabels = useCallback(
    (farmIds: number[], replace: boolean) => {
      setVisibleLabelIds((prev) => {
        const next = replace ? new Set<number>() : new Set(prev)
        farmIds.forEach((id) => next.add(id))
        return next
      })
      const ancestors = farmIds.flatMap((id) => getAncestorIds(id, displayLabelTree))
      setExpandRequest({ ids: [...farmIds, ...ancestors] })
      if (data && farmIds.length > 0) {
        const local = data.points.filter((p) => p.label_id === farmIds[0])
        const bounds = pointsToBounds(local, getEffectiveOrigin(data.mapInfo))
        if (bounds) setFlyTarget({ bounds })
      }
    },
    [displayLabelTree, data, setVisibleLabelIds]
  )
  const showFarmLabels = useCallback(
    (characters: CharacterEntry[], replace: boolean) =>
      showLabels(
        getTeamFarmLabels(characters, displayLabelTree).map((r) => r.id),
        replace
      ),
    [displayLabelTree, showLabels]
  )

  // Picking a region that lives on a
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
      const wanted = new Set(pendingLocate.pointIds ?? [])
      const labelPoints = data.points.filter((p) =>
        pendingLocate.pointIds ? wanted.has(p.id) : p.label_id === pendingLocate.labelId
      )
      const bounds = pointsToBounds(labelPoints, getEffectiveOrigin(data.mapInfo))
      if (bounds) setFlyTarget({ bounds, maxZoom: pendingLocate.pointIds ? QUEST_ZOOM : undefined })
      setPendingLocate(null)
    }
  }, [pendingLocate, currentMapId, data])

  // The Leaflet map is rebuilt for every map (MapView is keyed by map id):
  // forget the old instance as soon as the map changes, so nothing (the route
  // tour below, the zoom buttons) talks to a map that's being torn down.
  // Same when the window is hidden (a panel detached alone): the map is taken
  // down, which gives back its tiles and markers, and comes back in place.
  const mapPlace = useRef<{ mapId: number; center: L.LatLng; zoom: number } | null>(null)
  useEffect(() => {
    setMapInstance(null)
    if (!detached.mainVisible) setFlyTarget(null)
  }, [currentMapId, detached.mainVisible])
  useEffect(() => {
    if (!mapInstance) return
    const keep = (): void =>
      void (mapPlace.current = { mapId: currentMapId, center: mapInstance.getCenter(), zoom: mapInstance.getZoom() })
    mapInstance.on('moveend', keep)
    return () => void mapInstance.off('moveend', keep)
  }, [mapInstance, currentMapId])

  // Same again for a farm route whose points live on another map — started
  // only once the new map's Leaflet instance is up.
  const routeTourStart = routeTour.start
  useEffect(() => {
    if (
      pendingRoute &&
      mapInstance &&
      currentMapId === pendingRoute.mapId &&
      data &&
      data.mapInfo.id === pendingRoute.mapId
    ) {
      routeTourStart(pendingRoute.labelIds, { targets: pendingRoute.targets })
      setPendingRoute(null)
    }
  }, [pendingRoute, mapInstance, currentMapId, data, routeTourStart])

  /** Map holding the most points of these labels (ties: the current one). */
  const bestMapFor = useCallback(
    (labelIds: number[]): number | null => {
      const countByMap = new Map<number, number>()
      for (const id of labelIds)
        for (const { mapId } of globalPointsByLabel.get(id) ?? [])
          countByMap.set(mapId, (countByMap.get(mapId) ?? 0) + 1)
      if (countByMap.size === 0) return null
      if ((countByMap.get(currentMapId) ?? 0) > 0) return currentMapId
      return [...countByMap.entries()].sort((a, b) => b[1] - a[1])[0][0]
    },
    [globalPointsByLabel, currentMapId]
  )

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
      setVisibleLabelIds((prev) => {
        const next = new Set(prev)
        labelIds.forEach((id) => next.add(id))
        return next
      })
      // Points of these labels may all be on another map (a sub-map's
      // specialty, say): go there first, then start once it has loaded.
      const target = bestMapFor(labelIds)
      if (target !== null && target !== currentMapId) {
        routeTour.stop()
        setPendingRoute({ mapId: target, labelIds, targets })
        setCurrentMapId(target)
        return
      }
      routeTour.start(labelIds, { targets })
    },
    [currentMapId, routeTour.start, routeTour.stop, setVisibleLabelIds, bestMapFor]
  )

  /** From the region farm (zones not done yet) or the Explo tab (ready-made stops). */
  const handleStartRegionRoute = useCallback(
    (labelIds: number[], pointIds: Set<number>, groups?: number[][]) => {
      if (labelIds.length === 0) return
      setVisibleLabelIds((prev) => {
        const next = new Set(prev)
        labelIds.forEach((id) => next.add(id))
        return next
      })
      routeTour.start(labelIds, { pointIds, groups })
    },
    [routeTour.start, setVisibleLabelIds]
  )

  // Active codes not ticked as used yet: a count on the « Codes d'échange » button.
  const [codesUnused, setCodesUnused] = useState(0)
  useEffect(() => {
    let codes: string[] = []
    const count = (): void => {
      const used = readPersisted<string[]>('usedCodes') ?? []
      setCodesUnused(codes.filter((c) => !used.includes(c)).length)
    }
    window.api
      .getCodes(false)
      .then((d) => {
        codes = d.codes.map((c) => c.code)
        count()
      })
      .catch(() => {})
    // Ticked in the detached panel.
    const onStorage = (e: StorageEvent): void => void (e.key === 'carnet:usedCodes' && count())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  // « Plan du jour »: opens by itself once a game day when something is being farmed.
  const [planSeen, setPlanSeen] = usePersistentState<string>('dailyPlanSeen', '')
  // The panel laid over the map beside the sidebar, one at a time (several at
  // once: detached in their own windows, see PanelFrame).
  const [panel, setPanel] = useState<PanelName | null>(() =>
    planSeen !== dayKey() && (teamNames.length > 0 || weaponNames.length > 0) ? 'plan' : null
  )
  useEffect(() => {
    if (panel === 'plan') setPlanSeen(dayKey())
  }, [panel])
  // An import started from a terminal (voeux.ps1) shows here as it goes.
  const wishesDetached = detached.panels.includes('wishes')
  const wishImport = useWishImport(useCallback(() => void (!wishesDetached && setPanel('wishes')), [wishesDetached]))
  // Its button in the sidebar: opens it, closes it, or brings it back here.
  const togglePanel = (name: PanelName): void => {
    if (detached.panels.includes(name)) window.api.attachPanel(name)
    else setPanel((cur) => (cur === name ? null : name))
  }
  const [bookOpen, setBookOpen] = useState(false)
  const [prefarmRequest, setPrefarmRequest] = useState(0)
  useEffect(
    () =>
      window.api.onAttachPanel((name) => {
        if (name === 'prefarm') setPrefarmRequest((n) => n + 1)
        else setPanel(name)
      }),
    []
  )
  const closePanel = useCallback(() => setPanel(null), [])
  // A panel closing stays a moment, the time to slide away (.is-panel-leaving).
  const [leaving, setLeaving] = useState<PanelName | null>(null)
  const lastPanel = useRef(panel)
  useEffect(() => {
    const before = lastPanel.current
    lastPanel.current = panel
    if (panel || !before) return setLeaving(null)
    setLeaving(before)
    const t = setTimeout(() => setLeaving(null), PANEL_LEAVE_MS)
    return () => clearTimeout(t)
  }, [panel])
  const shownPanel = panel ?? leaving
  const isPanel = (name: PanelName): boolean => panel === name || detached.panels.includes(name)
  // Alt+B from the game (main.rs open_build): opens « Ma vitrine » over the
  // game, or closes it and hands the clicks back to the game.
  const buildKeyRef = useRef({ panel, interactive })
  buildKeyRef.current = { panel, interactive }
  useEffect(
    () =>
      window.api.onBuildShortcut(() => {
        if (buildKeyRef.current.panel === 'showcase') {
          setPanel(null)
          if (buildKeyRef.current.interactive) window.api.toggleOverlayInteractive()
        } else setPanel('showcase')
      }),
    []
  )

  // Asked by the detached pre-farm window; waits for the map when it was hidden.
  const [mainAction, setMainAction] = useState<MainAction | null>(null)
  useEffect(() => window.api.onMainAction(setMainAction), [])
  useEffect(() => {
    if (!mainAction || !mapInstance || !data) return
    setMainAction(null)
    if (mainAction.kind === 'route') handleStartFarmRoute(mainAction.labelIds, mainAction.targets)
    else showLabels(mainAction.labelIds, false)
  }, [mainAction, mapInstance, data, handleStartFarmRoute, showLabels])

  // ---- Explo tab: puzzles in several pieces, tied to their lock ----
  const chains = useMemo(() => CHAIN_KINDS.flatMap((kind) => buildChains(routePoints, kind)), [routePoints])
  // Lines on the map for the puzzles whose pieces or lock are shown.
  const chainLinks = useMemo(
    () =>
      chains
        .filter((c) => [...c.kind.keyLabels, ...c.kind.lockLabels].some((id) => visibleLabelIds.has(id)))
        .flatMap((c) => c.keys.map((k) => ({ from: k, to: c.lock, done: collected.has(k.id) }))),
    [chains, visibleLabelIds, collected]
  )
  const handleLocatePoints = useCallback(
    (ids: number[]) => {
      if (!data) return
      const wanted = new Set(ids)
      const bounds = pointsToBounds(
        data.points.filter((p) => wanted.has(p.id)),
        getEffectiveOrigin(data.mapInfo)
      )
      if (bounds) setFlyTarget({ bounds, maxZoom: QUEST_ZOOM })
    },
    [data]
  )

  // ---- Region mode (sidebar "Région" tab) ----
  // Entering it hides everything, shows the chosen root categories (chests and
  // challenges by default) in one region only, and flies there; leaving it
  // puts back what was shown before, on the map it was shown on.
  const [regionMode, setRegionMode] = useState(false)
  const [regionRoots, setRegionRoots] = usePersistentState<number[]>('regionModeRoots', DEFAULT_REGION_ROOTS)
  const [regionAreaId, setRegionAreaId] = usePersistentState<number | null>('regionFarmArea', null)
  // What to restore on leaving; also saved to disk, so closing the app in
  // region mode doesn't lose it (restored at the next launch, see below).
  const regionSnapshot = useRef<{ visible: Set<number>; mapId: number } | null>(null)
  const saveRegionSnapshot = (snap: { visible: Set<number>; mapId: number } | null): void => {
    regionSnapshot.current = snap
    writePersisted('regionSnapshot', snap ? { visible: [...snap.visible], mapId: snap.mapId } : null)
  }
  // Closed in region mode last time: put back what was shown before it.
  useEffect(() => {
    const saved = readPersisted<{ visible: number[]; mapId: number } | null>('regionSnapshot')
    if (!saved) return
    setVisibleLabelIds(new Set(saved.visible))
    setCurrentMapId(saved.mapId)
    writePersisted('regionSnapshot', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const regionArea =
    allAreas.find((a) => a.id === regionAreaId) ?? allAreas.find((a) => a.map_id === currentMapId) ?? allAreas[0] ?? null
  const regionLeafIds = useMemo(() => {
    const ids: number[] = []
    const leaves = (n: MapLabelNode): void => {
      if (n.children.length === 0) ids.push(n.id)
      else n.children.forEach(leaves)
    }
    displayLabelTree.filter((r) => regionRoots.includes(r.id)).forEach(leaves)
    return ids
  }, [displayLabelTree, regionRoots])

  const handleLocateZone = useCallback(
    (zone: MapZone) => {
      if (data) setFlyTarget({ bounds: areaToBounds(zone, getEffectiveOrigin(data.mapInfo)) })
    },
    [data]
  )

  // Asks "character route or current route?" only when a character with a
  // mappable route is selected; otherwise goes mini straight away. The route
  // is computed now, so it uses the calculator's current levels.
  const requestMinimap = useCallback(() => {
    const route =
      team.length > 0 ? farmRouteFor(mergeCosts(...team.map((c) => characterTotalCost(c))), displayLabelTree) : null
    if (route && route.labelIds.length > 0) setMinimapAsk(route)
    else enterMinimap()
  }, [team, displayLabelTree, enterMinimap])
  const requestMinimapRef = useRef(requestMinimap)
  requestMinimapRef.current = requestMinimap
  // Alt+M (global shortcut, handled in Rust) while full size lands here.
  useEffect(() => window.api.onMinimapRequest(() => requestMinimapRef.current()), [])
  const toggleMinimap = useCallback(
    () => (minimap ? exitMinimap() : requestMinimap()),
    [minimap, exitMinimap, requestMinimap]
  )
  const handleMinimapChoice = useCallback(
    (choice: MinimapChoice) => {
      if (choice === 'character' && minimapAsk) handleStartFarmRoute(minimapAsk.labelIds, minimapAsk.targets)
      enterMinimap()
    },
    [minimapAsk, handleStartFarmRoute, enterMinimap]
  )

  const labelsById = useMemo(() => {
    const byId = new Map<number, MapLabelNode>()
    const visit = (nodes: MapLabelNode[]): void =>
      nodes.forEach((n) => {
        byId.set(n.id, n)
        visit(n.children)
      })
    visit(displayLabelTree)
    return byId
  }, [displayLabelTree])
  const routeNodes = useMemo(
    () => routeTour.activeLabelIds.map((id) => labelsById.get(id)).filter((n): n is MapLabelNode => !!n),
    [routeTour.activeLabelIds, labelsById]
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

  // Switching map keeps the shown categories and the team: label ids are the
  // same on every map, so whatever exists on the new map just shows up there.
  const handleSelectMap = useCallback(
    (mapId: number) => {
      if (mapId === currentMapId) return
      routeTour.stop()
      setPendingRoute(null)
      setFlyTarget(null)
      setCurrentMapId(mapId)
    },
    [currentMapId, routeTour.stop, setCurrentMapId]
  )

  // Option (off by default): keep the regions already picked in this region
  // mode session on screen when switching to another one.
  const [keepPreviousRegions, setKeepPreviousRegions] = usePersistentState<boolean>('regionKeepPrevious', false)
  const [visitedAreaIds, setVisitedAreaIds] = useState<number[]>([])

  /** Region mode: shows the region's chests and challenges alone and flies there. */
  const focusRegion = useCallback(
    (area: AreaLabel) => {
      setVisitedAreaIds((prev) => (prev.includes(area.id) ? prev : [...prev, area.id]))
      setRegionAreaId(area.id)
      routeTour.stop()
      setVisibleLabelIds(new Set(regionLeafIds))
      handleSelectRegion(area)
    },
    [regionLeafIds, routeTour.stop, handleSelectRegion, setRegionAreaId, setVisibleLabelIds]
  )

  /** The region under the middle of the screen, if any. */
  const regionAtCenter = useCallback((): AreaLabel | null => {
    if (!mapInstance || !data) return null
    const c = mapInstance.getCenter()
    const origin = getEffectiveOrigin(data.mapInfo)
    return (
      allAreas.find((a) => {
        if (a.map_id !== data.mapInfo.id) return false
        const [[lat1, lng1], [lat2, lng2]] = areaToBounds(a, origin)
        return (
          c.lat >= Math.min(lat1, lat2) &&
          c.lat <= Math.max(lat1, lat2) &&
          c.lng >= Math.min(lng1, lng2) &&
          c.lng <= Math.max(lng1, lng2)
        )
      }) ?? null
    )
  }, [mapInstance, data, allAreas])

  // The nation under the middle of the map, for the sidebar's faint pattern
  // (index.css, data-region): read once a move ends, never while it moves.
  const [lookRegion, setLookRegion] = useState('')
  useEffect(() => {
    if (!mapInstance) return setLookRegion('')
    const read = (): void => setLookRegion(regionKey(regionAtCenter()?.name ?? ''))
    read()
    mapInstance.on('moveend', read)
    return () => void mapInstance.off('moveend', read)
  }, [mapInstance, regionAtCenter])

  const enterRegionMode = useCallback(() => {
    if (!regionMode) {
      saveRegionSnapshot({ visible: visibleLabelIds, mapId: currentMapId })
      setRegionMode(true)
    }
    // First time: the region being looked at rather than the list's first.
    const area = (regionAreaId === null ? regionAtCenter() : null) ?? regionArea
    if (area) focusRegion(area)
  }, [regionMode, visibleLabelIds, currentMapId, regionAreaId, regionAtCenter, regionArea, focusRegion])

  /** Back to what was shown before the region mode, on its map. */
  const exitRegionMode = useCallback(() => {
    if (!regionMode) return
    setRegionMode(false)
    setVisitedAreaIds([])
    routeTour.stop()
    const snapshot = regionSnapshot.current
    saveRegionSnapshot(null)
    // Left for farm mode: its spots are already on the map, keep them.
    if (!snapshot || farming) return
    setVisibleLabelIds(snapshot.visible)
    if (snapshot.mapId !== currentMapId) handleSelectMap(snapshot.mapId)
  }, [regionMode, farming, currentMapId, routeTour.stop, handleSelectMap, setVisibleLabelIds])

  // In region mode only the region's own points are drawn.
  const regionFiltered = regionMode && !!data && !!regionArea && regionArea.map_id === data.mapInfo.id
  const mapViewData = useMemo(() => {
    if (!data || !regionFiltered || !regionArea) return data
    const shown = new Set(keepPreviousRegions ? [...visitedAreaIds, regionArea.id] : [regionArea.id])
    return { ...data, points: data.points.filter((p) => shown.has(p.area_id)) }
  }, [data, regionFiltered, regionArea, keepPreviousRegions, visitedAreaIds])

  // Toggling a resource chip in region mode updates the map at once.
  useEffect(() => {
    if (regionMode) setVisibleLabelIds(new Set(regionLeafIds))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionLeafIds])

  const handleReturnToTeyvat = useCallback(() => handleSelectMap(TEYVAT_MAP_ID), [handleSelectMap])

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

  /** Flies to where a quest starts, switching map when it is elsewhere. */
  const handleLocateQuest = useCallback(
    (q: Quest) => {
      const located = q.pointIds.map((id) => questState.pointsById.get(id)).filter((g) => !!g)
      if (located.length === 0 || !data) return
      setOpenQuestId(q.id)
      const here = located.filter((g) => g.mapId === data.mapInfo.id)
      if (here.length > 0) {
        const bounds = pointsToBounds(
          here.map((g) => g.point),
          getEffectiveOrigin(data.mapInfo)
        )
        if (bounds) setFlyTarget({ bounds, maxZoom: QUEST_ZOOM })
        return
      }
      const mapId = located[0].mapId
      setPendingLocate({ mapId, pointIds: located.filter((g) => g.mapId === mapId).map((g) => g.point.id) })
      setCurrentMapId(mapId)
    },
    [questState.pointsById, data, setCurrentMapId]
  )

  /** Adds a character to the team (showing its farm spots), or removes it. */
  const handleToggleMember = useCallback(
    (character: CharacterEntry) => {
      if (teamNames.includes(character.name)) {
        const rest = team.filter((c) => c.name !== character.name)
        setTeamNames(rest.map((c) => c.name))
        // Hide spots nobody left in the team still needs.
        const keep = new Set(getTeamFarmLabels(rest, displayLabelTree).map((r) => r.id))
        const drop = getTeamFarmLabels([character], displayLabelTree).filter((r) => !keep.has(r.id))
        setVisibleLabelIds((prev) => {
          const next = new Set(prev)
          drop.forEach((r) => next.delete(r.id))
          return next
        })
        if (rest.length === 0 && weaponNames.length === 0) {
          setExpandRequest(null)
          routeTour.stop()
        }
        return
      }
      setTeamNames([...teamNames, character.name])
      showFarmLabels([character], !farming)
    },
    [teamNames, team, farming, weaponNames, displayLabelTree, showFarmLabels, routeTour.stop, setTeamNames, setVisibleLabelIds]
  )

  /** Starts farming for a weapon on its own (showing its enemies), or stops. */
  const handleToggleWeapon = useCallback(
    (weapon: WeaponEntry) => {
      const ids = getStandaloneWeaponLabelIds(weapon.name, displayLabelTree)
      if (weaponNames.includes(weapon.name)) {
        const rest = weaponNames.filter((n) => n !== weapon.name)
        setWeaponNames(rest)
        const keep = new Set(getFarmTargetLabels(team, rest, displayLabelTree).map((r) => r.id))
        setVisibleLabelIds((prev) => {
          const next = new Set(prev)
          ids.filter((id) => !keep.has(id)).forEach((id) => next.delete(id))
          return next
        })
        if (rest.length === 0 && team.length === 0) {
          setExpandRequest(null)
          routeTour.stop()
        }
        return
      }
      setWeaponNames([...weaponNames, weapon.name])
      showLabels(ids, !farming)
    },
    [weaponNames, team, farming, displayLabelTree, showLabels, routeTour.stop, setWeaponNames, setVisibleLabelIds]
  )

  const handleClearTeam = useCallback(() => {
    setTeamNames([])
    setWeaponNames([])
    setVisibleLabelIds(new Set())
    setExpandRequest(null)
    routeTour.stop()
  }, [routeTour.stop, setTeamNames, setWeaponNames, setVisibleLabelIds])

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
    <div
      className={`app${interactive ? '' : ' app--passthrough'}${minimap ? ' app--mini' : ''}${!panel && leaving ? ' is-panel-leaving' : ''}`}
      data-region={lookRegion || undefined}
      style={bodyStyle}
    >
      {minimap && (
        <div className="mini-bar">
          {/* Grab anywhere here to move the mini-map (native window drag). */}
          <span className="mini-bar__drag app-drag-region" title="Glisser pour déplacer">
            <svg className="mini-bar__grip" viewBox="0 0 10 16" width="8" height="13" aria-hidden="true">
              {[3, 8, 13].map((y) => (
                <g key={y}>
                  <circle cx="2.5" cy={y} r="1.2" fill="currentColor" />
                  <circle cx="7.5" cy={y} r="1.2" fill="currentColor" />
                </g>
              ))}
            </svg>
            <span className="mini-bar__title">
              {routeNodes.length > 0
                ? routeNodes.length > 1
                  ? `${routeNodes[0].name} + ${routeNodes.length - 1}`
                  : routeNodes[0].name
                : 'Mini-carte'}
            </span>
          </span>
          <button
            className="mini-bar__btn"
            onClick={exitMinimap}
            title="Revenir en grand (Alt+M)"
            aria-label="Revenir en grand"
          >
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <path
                d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      )}
      {/* Mounted for the whole session: one check per launch; hidden while mini. */}
      <Splash />
      <UpdateDialog hidden={minimap} />
      <NoticeDialog hidden={minimap} />
      {minimapAsk && team.length > 0 && (
        <MinimapDialog
          characterName={team.map((c) => c.name).join(', ')}
          characterRoute={minimapAsk}
          currentRoute={
            routeNodes.length > 0
              ? { nodes: routeNodes, step: routeTour.groupIndex + 1, steps: routeTour.groupCount }
              : null
          }
          onChoose={handleMinimapChoice}
          onCancel={() => setMinimapAsk(null)}
        />
      )}
      <div className="app-map-layer" style={mapLayerStyle}>
        {!data && (
          <div className="state-message state-message--overlay">
            <span className="spinner" />
            <span>Chargement de la carte de Teyvat…</span>
          </div>
        )}
        {data && detached.mainVisible && (
          <MapView
            key={data.mapInfo.id}
            minimap={minimap}
            routeTeleport={routeTeleport}
            mapData={mapViewData ?? data}
            visibleLabelIds={visibleLabelIds}
            collected={collected}
            onToggleCollected={toggle}
            flyTarget={flyTarget}
            currentTourGroup={currentTourGroup}
            floorOrdinals={floorOrdinals}
            selectedFloor={selectedFloor}
            onMapReady={handleMapReady}
            questPins={questPins}
            onOpenQuest={setOpenQuestId}
            chainLinks={chainLinks}
            openRequest={openRequest}
            place={mapPlace.current?.mapId === data.mapInfo.id ? mapPlace.current : null}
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
          team={team}
          onToggleMember={handleToggleMember}
          onClearTeam={handleClearTeam}
          weapons={weaponNames}
          onToggleWeapon={handleToggleWeapon}
          onStartFarmRoute={handleStartFarmRoute}
          routeLabelIds={routeTour.activeLabelIds}
          routeLabelId={routeTour.activeLabelId}
          onToggleRoute={handleToggleRoute}
          mapName={data.mapInfo.name}
          maps={maps}
          onSelectMap={handleSelectMap}
          areas={availableAreas}
          currentMapId={currentMapId}
          onSelectRegion={handleSelectRegion}
          isOnSubmap={currentMapId !== TEYVAT_MAP_ID}
          onReturnToTeyvat={handleReturnToTeyvat}
          regionPanel={
            <RegionFarmPanel
              labelTree={displayLabelTree}
              points={routePoints}
              zones={data.zones ?? EMPTY_ZONES}
              areas={allAreas}
              area={regionArea}
              onSelectArea={focusRegion}
              roots={regionRoots}
              keepPrevious={keepPreviousRegions}
              onToggleKeepPrevious={() => setKeepPreviousRegions((v) => !v)}
              onToggleRoot={(id) =>
                setRegionRoots((prev) => (prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]))
              }
              currentMapId={data.mapInfo.id}
              collected={collected}
              onLocateZone={handleLocateZone}
              onLocateLabel={handleLocateLabel}
              onStartRoute={handleStartRegionRoute}
            />
          }
          questPanel={
            <QuestPanel
              state={questState}
              openId={openQuestId}
              onOpen={setOpenQuestId}
              showOnMap={questsOnMap}
              onToggleShowOnMap={() => setQuestsOnMap((v) => !v)}
              onLocate={handleLocateQuest}
              onVisibleChange={setVisibleQuests}
            />
          }
          explorePanel={
            <ExplorePanel
              points={routePoints}
              chains={chains}
              labelsById={labelsById}
              areas={allAreas}
              collected={collected}
              onTeyvat={currentMapId === TEYVAT_MAP_ID}
              onReturnToTeyvat={handleReturnToTeyvat}
              onStartRoute={handleStartRegionRoute}
              onShowLabels={(ids) => showLabels(ids, false)}
              onLocatePoints={handleLocatePoints}
            />
          }
          onQuestTabChange={setQuestTabOpen}
          onEnterRegionMode={enterRegionMode}
          onExitRegionMode={exitRegionMode}
          onShowLabels={(ids) => showLabels(ids, false)}
          isPanel={isPanel}
          onTogglePanel={togglePanel}
          onOpenBook={() => setBookOpen(true)}
          codesUnused={codesUnused}
          prefarmRequest={prefarmRequest}
        />
      )}
      {bookOpen && !minimap && <StoryBook onClose={() => setBookOpen(false)} />}
      {shownPanel === 'primo' && <PrimoCalculator onClose={closePanel} />}
      {shownPanel === 'codes' && <CodesPanel onClose={closePanel} onUnused={setCodesUnused} />}
      {shownPanel === 'wishes' && <WishesPanel onClose={closePanel} progress={wishImport} />}
      {shownPanel === 'plan' && <DailyPlan teamNames={teamNames} weaponNames={weaponNames} onClose={closePanel} />}
      {shownPanel === 'showcase' && <ShowcasePanel onClose={closePanel} sidebarHidden={sidebarCollapsed || !data} />}

      {data && farming && !sidebarCollapsed && (
        <WeaponPanel
          team={team}
          weapons={weaponNames}
          onToggleWeapon={handleToggleWeapon}
          labelTree={displayLabelTree}
          collected={collected}
          globalPointsByLabel={globalPointsByLabel}
          routeLabelIds={routeTour.activeLabelIds}
          onStartFarmRoute={handleStartFarmRoute}
        />
      )}

      {regionMode && regionArea && !minimap && (
        <div className="region-badge" role="status">
          <span className="eyebrow">Mode région</span>
          <span className="region-badge__name">{regionArea.name}</span>
        </div>
      )}

      <div className="right-stack">
        {data && farming && (
          <CharacterMaterialsPanel
            characters={team}
            weapons={weaponNames}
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
        gamepad={gamepad}
        gamepadEnabled={gamepadEnabled}
        onGamepadEnabledChange={setGamepadEnabled}
      />
      {padMode && !padMenu && mapInstance && padPoints && (
        <PadReticle map={mapInstance} index={padPoints} collected={collected} labelsById={labelsById} />
      )}
      <PadNavigator
        active={padMode}
        windows={gamepad?.windows ?? 1}
        routeActive={routeTour.activeLabelIds.length > 0}
        onMenuChange={handlePadMenu}
        map={padMap}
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
          autoAdvance={routeAutoAdvance}
          onToggleAutoAdvance={() => setRouteAutoAdvance((v) => !v)}
          teleport={
            routeTeleport
              ? {
                  name: routeTeleport.name,
                  index: teleportIndex,
                  count: teleportChoices.length,
                  onFly: flyToTeleport,
                  onOther: () => setTeleportIndex((i) => (i + 1) % teleportChoices.length)
                }
              : null
          }
          onDone={() => routeTour.currentGroupPoints && collectMany(routeTour.currentGroupPoints.map((p) => p.id))}
        />
      )}
    </div>
  )
}
