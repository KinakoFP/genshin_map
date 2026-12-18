import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { AreaLabel, MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint, MapEntry } from '../hooks/useAllMapsData'
import type { CharacterEntry } from '../data/charactersData'
import { CharacterPicker } from './CharacterPicker'
import { WeaponPicker } from './WeaponPicker'
import type { WeaponEntry } from '../../../shared/characterTypes'
import { AscensionCalculator, TeamCalculator } from './AscensionCalculator'
import { DomainToday } from './DomainToday'
import { RegionSelector } from './RegionSelector'
import { MapSwitcher } from './MapSwitcher'
import { PanelActions } from './PanelFrame'
import type { PanelName } from '../api'
import { ProfileBanner } from './ProfileBanner'
import { PrefarmPanel } from './PrefarmPanel'
import { TeamBar, type TeamFocus } from './TeamBar'
import { usePersistentState } from '../hooks/usePersistentState'

interface Progress {
  done: number
  total: number
}

type FilterMode = 'all' | 'shown' | 'todo' | 'region' | 'prefarm' | 'quests' | 'explore'

function getLeafIds(node: MapLabelNode): number[] {
  if (node.children.length === 0) return [node.id]
  return node.children.flatMap(getLeafIds)
}

/** Keeps leaves passing `keep` plus the groups leading to them. */
function filterTree(nodes: MapLabelNode[], keep: (leaf: MapLabelNode) => boolean, query: string): MapLabelNode[] {
  const q = query.toLocaleLowerCase()

  const filterNode = (node: MapLabelNode): MapLabelNode | null => {
    const selfMatches = !q || node.name.toLocaleLowerCase().includes(q)
    if (node.children.length === 0) return selfMatches && keep(node) ? node : null

    // A group whose own name matches the search keeps every child that
    // passes the mode filter, not only the ones matching the query.
    const filteredChildren = node.children
      .map((child) => (q && selfMatches ? (filterTree([child], keep, '')[0] ?? null) : filterNode(child)))
      .filter((n): n is MapLabelNode => n !== null)
    if (filteredChildren.length === 0) return null
    return { ...node, children: filteredChildren }
  }

  return nodes.map(filterNode).filter((n): n is MapLabelNode => n !== null)
}

function CategoryGroup({
  node,
  depth,
  visibleLabelIds,
  expandedIds,
  forceExpanded,
  leafProgress,
  highlightIds,
  routeLabelId,
  onToggle,
  onToggleExpand,
  onReset,
  onLocate,
  onToggleRoute
}: {
  node: MapLabelNode
  depth: number
  visibleLabelIds: Set<number>
  expandedIds: Set<number>
  forceExpanded: boolean
  leafProgress: Map<number, Progress>
  highlightIds: Set<number>
  routeLabelId: number | null
  onToggle: (ids: number[], show: boolean) => void
  onToggleExpand: (id: number) => void
  onReset: (ids: number[]) => void
  onLocate: (labelId: number) => void
  onToggleRoute: (labelId: number) => void
}) {
  const leafIds = useMemo(() => getLeafIds(node), [node])
  const visibleCount = leafIds.filter((id) => visibleLabelIds.has(id)).length
  const checked = visibleCount === leafIds.length
  const indeterminate = visibleCount > 0 && visibleCount < leafIds.length
  const isLeaf = node.children.length === 0
  const isExpanded = forceExpanded || expandedIds.has(node.id)

  const progress = useMemo<Progress>(
    () =>
      leafIds.reduce(
        (acc, id) => {
          const p = leafProgress.get(id)
          if (p) {
            acc.done += p.done
            acc.total += p.total
          }
          return acc
        },
        { done: 0, total: 0 }
      ),
    [leafIds, leafProgress]
  )
  const complete = progress.total > 0 && progress.done === progress.total
  const pct = progress.total > 0 ? (progress.done / progress.total) * 100 : 0

  const rowClass = [
    'cat-row',
    isLeaf ? 'cat-row--leaf' : 'cat-row--group',
    depth === 0 ? 'cat-row--root' : '',
    visibleCount > 0 ? 'is-on' : '',
    highlightIds.has(node.id) ? 'cat-row--highlight' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <li className="cat-node" style={{ '--depth': depth } as CSSProperties}>
      <div className={rowClass}>
        <span className="cat-icon">{node.icon && <img src={node.icon} alt="" />}</span>

        {isLeaf ? (
          <button
            className="cat-name cat-name--locate"
            onClick={() => onLocate(node.id)}
            title="Localiser sur la carte"
          >
            {node.name}
          </button>
        ) : (
          <button
            className="cat-name"
            onClick={() => onToggleExpand(node.id)}
            aria-expanded={isExpanded}
            title={isExpanded ? 'Réduire' : 'Développer'}
          >
            <span className="cat-name__text">{node.name}</span>
            <svg
              viewBox="0 0 10 10"
              width="9"
              height="9"
              className={`cat-chevron${isExpanded ? ' is-open' : ''}`}
              aria-hidden="true"
            >
              <path d="M3 2 L7 5 L3 8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>
        )}

        {isLeaf && (
          <span className="cat-actions">
            <button
              className="ghost-btn ghost-btn--sm reveal"
              onClick={() => onReset(leafIds)}
              title="Réinitialiser cette catégorie"
              aria-label="Réinitialiser cette catégorie"
            >
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path
                  d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3.5H10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              className={`ghost-btn ghost-btn--sm reveal${routeLabelId === node.id ? ' is-active' : ''}`}
              onClick={() => onToggleRoute(node.id)}
              title="Itinéraire de récolte optimisé (zone visible)"
              aria-label="Itinéraire de récolte"
            >
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                <circle cx="3.5" cy="12.5" r="1.5" fill="currentColor" />
                <circle cx="12.5" cy="3.5" r="1.5" fill="currentColor" />
                <path
                  d="M3.5 12.5C7 12.5 5 3.5 12.5 3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeDasharray="1.6 1.8"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </span>
        )}

        {progress.total > 0 && (
          <span className={`cat-count${complete ? ' is-complete' : ''}`}>
            {progress.done.toLocaleString('fr-FR')}
            <span className="cat-count__total"> / {progress.total.toLocaleString('fr-FR')}</span>
          </span>
        )}

        <label className="check" title={checked ? 'Masquer sur la carte' : 'Afficher sur la carte'}>
          <input
            type="checkbox"
            checked={checked}
            aria-label={`Afficher ${node.name}`}
            ref={(el) => {
              if (el) el.indeterminate = indeterminate
            }}
            onChange={(e) => onToggle(leafIds, e.target.checked)}
          />
          <span className="check__box" aria-hidden="true" />
        </label>

        <span className="cat-rule" aria-hidden="true">
          <span className={complete ? 'is-complete' : undefined} style={{ width: `${pct}%` }} />
        </span>
      </div>
      {!isLeaf && isExpanded && (
        <ul className="cat-children">
          {node.children.map((child) => (
            <CategoryGroup
              key={child.id}
              node={child}
              depth={depth + 1}
              visibleLabelIds={visibleLabelIds}
              expandedIds={expandedIds}
              forceExpanded={forceExpanded}
              leafProgress={leafProgress}
              highlightIds={highlightIds}
              routeLabelId={routeLabelId}
              onToggle={onToggle}
              onToggleExpand={onToggleExpand}
              onReset={onReset}
              onLocate={onLocate}
              onToggleRoute={onToggleRoute}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Modes with their own panel (not a filter of the map's categories). */
const SIDE_MODES = new Set<FilterMode>(['prefarm', 'quests', 'explore'])
const SIDEBAR_MODES: { id: 'map' | 'prefarm' | 'quests' | 'explore'; label: string; title: string; icon: string }[] = [
  { id: 'map', label: 'Carte', title: 'Catégories de la carte', icon: 'M1.5 4 6 2l4 2 4.5-2v10L10 14l-4-2-4.5 2zM6 2v10M10 4v10' },
  {
    id: 'prefarm',
    label: 'Préfarm',
    title: 'Préparer les matériaux des prochains persos',
    icon: 'M3 13.5h10M5 13.5V8l3-5.5L11 8v5.5M8 2.5v11'
  },
  { id: 'quests', label: 'Quêtes', title: 'Guide des quêtes', icon: 'M4 1.5h6l2.5 2.5v10.5H4zM6.5 6h4M6.5 8.5h4M6.5 11h2.5' },
  {
    id: 'explore',
    label: 'Explo',
    title: 'Énigmes en plusieurs étapes, fées, primogemmes faciles, oculus',
    icon: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM10.5 5.5 9 9l-3.5 1.5L7 7z'
  }
]

export function CategorySidebar({
  labelTree,
  globalPointsByLabel,
  collected,
  visibleLabelIds,
  onChangeVisible,
  onResetLabels,
  onLocateLabel,
  collapsed,
  expandRequest,
  team,
  onToggleMember,
  onClearTeam,
  weapons,
  onToggleWeapon,
  onStartFarmRoute,
  routeLabelIds,
  routeLabelId,
  onToggleRoute,
  mapName,
  maps,
  onSelectMap,
  areas,
  currentMapId,
  onSelectRegion,
  isOnSubmap,
  onReturnToTeyvat,
  regionPanel,
  questPanel,
  explorePanel,
  onQuestTabChange,
  onEnterRegionMode,
  onExitRegionMode,
  onShowLabels,
  isPanel,
  onTogglePanel,
  onOpenBook,
  codesUnused,
  prefarmRequest
}: {
  labelTree: MapLabelNode[]
  /** label_id -> every point for it across every map (Teyvat + sub-maps) —
   *  see hooks/useAllMapsData.ts — so counts and "done" reflect the whole
   *  game, not just whichever map is currently on screen. */
  globalPointsByLabel: Map<number, GlobalPoint[]>
  collected: Set<number>
  visibleLabelIds: Set<number>
  onChangeVisible: (next: Set<number>) => void
  onResetLabels: (labelIds: number[]) => void
  onLocateLabel: (labelId: number) => void
  collapsed: boolean
  expandRequest: { ids: number[] } | null
  /** Characters being farmed for; empty = explore mode. */
  team: CharacterEntry[]
  /** Adds the character to the team, or removes it if already there. */
  onToggleMember: (character: CharacterEntry) => void
  onClearTeam: () => void
  /** Weapons farmed on their own ("Farmer pour une arme"), by name. */
  weapons: string[]
  onToggleWeapon: (weapon: WeaponEntry) => void
  /** Calculator "farm" buttons: start a tour through these labels (see useRouteTour). */
  onStartFarmRoute: (labelIds: number[], targets: Record<number, number>) => void
  routeLabelIds: number[]
  routeLabelId: number | null
  onToggleRoute: (labelId: number) => void
  mapName: string
  /** Teyvat + every sub-map, from HoYoLAB's catalogue (useAllMapsData). */
  maps: MapEntry[]
  onSelectMap: (mapId: number) => void
  areas: AreaLabel[]
  currentMapId: number
  onSelectRegion: (area: AreaLabel) => void
  isOnSubmap: boolean
  onReturnToTeyvat: () => void
  /** The region farm (RegionFarmPanel), shown in place of the tree on its tab. */
  regionPanel: ReactNode
  /** The quest guide (QuestPanel), on its own tab. */
  questPanel: ReactNode
  /** Puzzles and exploration routes (ExplorePanel), on its own tab. */
  explorePanel: ReactNode
  /** Tells App the "Quêtes" tab is open (loads quests, shows their pins). */
  onQuestTabChange: (open: boolean) => void
  /** The "Région" tab is a mode: see App.tsx (region mode). */
  onEnterRegionMode: () => void
  onExitRegionMode: () => void
  /** Adds categories to the map (prefarm). */
  onShowLabels: (labelIds: number[]) => void
  /** A side panel is open, here or in its own window (see PanelFrame.tsx). */
  isPanel: (panel: PanelName) => boolean
  onTogglePanel: (panel: PanelName) => void
  /** « L'histoire de Genshin », the book of the Archon quests. */
  onOpenBook: () => void
  /** Active « Codes d'échange » not used yet. */
  codesUnused: number
  /** Goes up when the detached pre-farm is brought back here. */
  prefarmRequest: number
}) {
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<FilterMode>('all')
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set())
  const [highlightIds, setHighlightIds] = useState<Set<number>>(new Set())
  // Opening the "Région" tab enters the region mode, leaving it (another
  // tab, or farm mode) exits and restores the map.
  const inRegionTab = mode === 'region' && team.length === 0 && weapons.length === 0
  const regionModeRef = useRef({ onEnterRegionMode, onExitRegionMode })
  regionModeRef.current = { onEnterRegionMode, onExitRegionMode }
  const questTabRef = useRef(onQuestTabChange)
  questTabRef.current = onQuestTabChange
  const inQuestTab = mode === 'quests' && team.length === 0 && weapons.length === 0
  useEffect(() => questTabRef.current(inQuestTab), [inQuestTab])
  useEffect(() => {
    if (inRegionTab) regionModeRef.current.onEnterRegionMode()
    else regionModeRef.current.onExitRegionMode()
  }, [inRegionTab])
  useEffect(() => {
    if (prefarmRequest) setMode('prefarm')
  }, [prefarmRequest])
  const [compact, setCompact] = usePersistentState('calcCompact', false)
  const toggleCompact = (): void => setCompact((v) => !v)
  // Which team member's calculator is open; null = "Tous" (summed list).
  const [focusName, setFocusName] = useState<TeamFocus>(null)
  const farming = team.length > 0 || weapons.length > 0
  const focused =
    team.find((c) => c.name === focusName) ?? (team.length === 1 && weapons.length === 0 ? team[0] : null)
  // A newly added member gets the focus, so its levels can be set right away.
  const teamKey = team.map((c) => c.name).join('|')
  const prevTeam = useRef<string[]>([])
  useEffect(() => {
    const names = team.map((c) => c.name)
    const added = names.find((n) => !prevTeam.current.includes(n))
    if (added && prevTeam.current.length > 0) setFocusName(added)
    else if (focusName && !names.includes(focusName)) setFocusName(null)
    prevTeam.current = names
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamKey])

  useEffect(() => {
    if (!expandRequest) return
    setExpandedIds((prev) => new Set([...prev, ...expandRequest.ids]))
    setHighlightIds(new Set(expandRequest.ids))
    const timeout = setTimeout(() => setHighlightIds(new Set()), 2200)
    return () => clearTimeout(timeout)
  }, [expandRequest])

  const leafProgress = useMemo(() => {
    const map = new Map<number, Progress>()
    for (const [labelId, entries] of globalPointsByLabel) {
      let done = 0
      for (const { point } of entries) if (collected.has(point.id)) done++
      map.set(labelId, { done, total: entries.length })
    }
    return map
  }, [globalPointsByLabel, collected])

  const overall = useMemo(() => {
    let done = 0
    let total = 0
    for (const p of leafProgress.values()) {
      done += p.done
      total += p.total
    }
    return { done, total }
  }, [leafProgress])

  const trimmed = query.trim()
  const filtered = useMemo(() => {
    if (!trimmed && mode === 'all') return labelTree
    const keep = (leaf: MapLabelNode): boolean => {
      if (mode === 'shown') return visibleLabelIds.has(leaf.id)
      if (mode === 'todo') {
        const p = leafProgress.get(leaf.id)
        return !!p && p.total > 0 && p.done < p.total
      }
      return true
    }
    return filterTree(labelTree, keep, trimmed)
  }, [labelTree, trimmed, mode, visibleLabelIds, leafProgress])
  const forceExpanded = trimmed.length > 0 || mode !== 'all'

  const shownCount = visibleLabelIds.size

  const handleToggle = (ids: number[], show: boolean): void => {
    const next = new Set(visibleLabelIds)
    for (const id of ids) {
      if (show) next.add(id)
      else next.delete(id)
    }
    onChangeVisible(next)
  }

  const handleToggleExpand = (id: number): void => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const overallPct = overall.total > 0 ? (overall.done / overall.total) * 100 : 0

  return (
    <aside className={`sidebar${collapsed ? ' sidebar--collapsed' : ''}`} aria-hidden={collapsed}>
      {!farming && <ProfileBanner onOpen={() => onTogglePanel('showcase')} />}
      {farming ? (
        <div className="sidebar__head sidebar__head--char">
          <div className="sidebar__head-row">
            <button className="back-link" onClick={onClearTeam}>
              <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
                <path d="M7.5 3l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              Explorer
            </button>
            <MapSwitcher
              variant="inline"
              maps={maps}
              currentMapId={currentMapId}
              currentName={mapName}
              onSelectMap={onSelectMap}
            />
          </div>
          <TeamBar
            team={team}
            weaponCount={weapons.length}
            focus={focused?.name ?? null}
            onFocus={setFocusName}
            onToggleMember={onToggleMember}
          />
        </div>
      ) : (
        <div className="sidebar__head">
          <div className="sidebar__title-row">
            <span className="eyebrow">Carte</span>
            <RegionSelector
              areas={areas}
              currentMapId={currentMapId}
              onSelectRegion={onSelectRegion}
              isOnSubmap={isOnSubmap}
              onReturnToTeyvat={onReturnToTeyvat}
            />
          </div>
          <MapSwitcher
            variant="title"
            maps={maps}
            currentMapId={currentMapId}
            currentName={mapName}
            onSelectMap={onSelectMap}
          />
          {overall.total > 0 && (
            <>
              <div className="sidebar__meta">
                <span>
                  {overall.done.toLocaleString('fr-FR')} sur {overall.total.toLocaleString('fr-FR')} points
                </span>
                <span className="sidebar__meta-pct">{Math.round(overallPct)} %</span>
              </div>
              <div className="hairline" aria-hidden="true">
                <span style={{ width: `${overallPct}%` }} />
              </div>
            </>
          )}
        </div>
      )}

      {farming ? (
        // Character mode: the farm list lives in its own panel on the right
        // (see App.tsx); the sidebar holds the cost breakdown.
        focused ? (
          <AscensionCalculator
            key={focused.name}
            character={focused}
            labelTree={labelTree}
            collected={collected}
            globalPointsByLabel={globalPointsByLabel}
            routeLabelIds={routeLabelIds}
            onStartFarmRoute={onStartFarmRoute}
            compact={compact}
            onToggleCompact={toggleCompact}
          />
        ) : (
          <TeamCalculator
            characters={team}
            weapons={weapons}
            labelTree={labelTree}
            collected={collected}
            globalPointsByLabel={globalPointsByLabel}
            routeLabelIds={routeLabelIds}
            onStartFarmRoute={onStartFarmRoute}
            compact={compact}
            onToggleCompact={toggleCompact}
          />
        )
      ) : (
        <>
          <div className="sidebar__tools">
            <label className="line-field">
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M10.5 10.5 L14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              <input
                type="text"
                placeholder="Rechercher"
                aria-label="Rechercher une catégorie"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  className="ghost-btn ghost-btn--sm"
                  onClick={() => setQuery('')}
                  title="Effacer"
                  aria-label="Effacer la recherche"
                >
                  <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true">
                    <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </label>
            <div className="farm-triggers">
              <CharacterPicker variant="row" selectedNames={[]} onToggle={onToggleMember} />
              <WeaponPicker variant="row" selectedNames={weapons} onToggle={onToggleWeapon} />
            </div>
            <div className="side-triggers">
            <button
              className={`showcase-trigger${isPanel('plan') ? ' is-open' : ''}`}
              onClick={() => onTogglePanel('plan')}
              aria-expanded={isPanel('plan')}
              title="Domaines ouverts, boss hebdomadaires et résine, pour tes persos et armes à farmer"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              <span>Plan du jour</span>
            </button>
            <button
              className={`showcase-trigger${isPanel('showcase') ? ' is-open' : ''}`}
              onClick={() => onTogglePanel('showcase')}
              aria-expanded={isPanel('showcase')}
              title="Les persos de ta vitrine en jeu, comparés au build conseillé"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <circle cx="8" cy="5.5" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M3 13.5c.8-2.6 2.7-3.8 5-3.8s4.2 1.2 5 3.8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              <span>Vitrine et builds</span>
            </button>
            <button
              className={`showcase-trigger${isPanel('primo') ? ' is-open' : ''}`}
              onClick={() => onTogglePanel('primo')}
              aria-expanded={isPanel('primo')}
              title="Combien de vœux tu auras à une date : la prochaine bannière ou n'importe quel jour"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M8 1.8 10 6l4.2 2L10 10l-2 4.2L6 10 1.8 8 6 6Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
              <span>Primogemmes</span>
            </button>
            <button
              className={`showcase-trigger${isPanel('codes') ? ' is-open' : ''}`}
              onClick={() => onTogglePanel('codes')}
              aria-expanded={isPanel('codes')}
              title="Les codes d’échange encore actifs et leurs récompenses"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <rect x="2" y="5.5" width="12" height="8" rx="1.3" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M2 8.5h12M8 5.5v8M8 5.5C6.5 2.5 4 3.5 5.5 5.5M8 5.5c1.5-3 4-2 2.5 0" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              <span>Codes d’échange</span>
              {codesUnused > 0 && <span className="side-triggers__badge">{codesUnused}</span>}
            </button>
            <button
              className={`showcase-trigger${isPanel('wishes') ? ' is-open' : ''}`}
              onClick={() => onTogglePanel('wishes')}
              aria-expanded={isPanel('wishes')}
              title="Importe ton historique de vœux : pity, 50/50 et tous tes 5★"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M10.5 2.5 11.4 5l2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9L9.6 5ZM7 8.5l-4.5 5M4.8 6.5 2.5 9M9.5 11l-2.3 2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Mes vœux</span>
            </button>
            </div>
            <button
              className="showcase-trigger book-trigger"
              onClick={onOpenBook}
              title="Toutes les quêtes d’Archons à lire comme un livre, avec ton marque-page"
            >
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <path d="M8 4C6.4 2.9 4.2 2.6 1.8 2.9v9.6c2.4-.3 4.6 0 6.2 1.1 1.6-1.1 3.8-1.4 6.2-1.1V2.9C11.8 2.6 9.6 2.9 8 4Zm0 0v9.6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
              <span>L’histoire de Genshin</span>
            </button>
          </div>

          {/* Modes as a compact segmented bar (icon + name of the active one),
              then the map filters only while on the map. */}
          <div className="mode-bar" role="tablist" aria-label="Mode">
            {SIDEBAR_MODES.map((m) => {
              const active = m.id === 'map' ? !SIDE_MODES.has(mode) : mode === m.id
              return (
                <button
                  key={m.id}
                  role="tab"
                  aria-selected={active}
                  className={`mode-bar__btn${active ? ' is-active' : ''}`}
                  onClick={() => setMode(m.id === 'map' ? (SIDE_MODES.has(mode) ? 'all' : mode) : m.id)}
                  title={m.title}
                >
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d={m.icon} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="mode-bar__label">{m.label}</span>
                </button>
              )
            })}
          </div>
          {!SIDE_MODES.has(mode) && (
          <div className="text-tabs text-tabs--dense" role="tablist" aria-label="Filtrer les catégories">
            <button
              role="tab"
              aria-selected={mode === 'all'}
              className={`text-tab${mode === 'all' ? ' is-active' : ''}`}
              onClick={() => setMode('all')}
            >
              Toutes
            </button>
            <button
              role="tab"
              aria-selected={mode === 'shown'}
              className={`text-tab${mode === 'shown' ? ' is-active' : ''}`}
              onClick={() => setMode('shown')}
            >
              Affichées
              {shownCount > 0 && <span className="text-tab__count">{shownCount}</span>}
            </button>
            <button
              role="tab"
              aria-selected={mode === 'todo'}
              className={`text-tab${mode === 'todo' ? ' is-active' : ''}`}
              onClick={() => setMode('todo')}
            >
              À finir
            </button>
            <button
              role="tab"
              aria-selected={mode === 'region'}
              className={`text-tab${mode === 'region' ? ' is-active' : ''}`}
              onClick={() => setMode('region')}
            >
              Région
            </button>
            {mode === 'region' && (
              <button
                className="link-btn text-tabs__end"
                onClick={() => setMode('all')}
                title="Quitter le mode région et retrouver l’affichage d’avant"
              >
                Quitter
              </button>
            )}
            {shownCount > 0 && mode !== 'region' && mode !== 'prefarm' && mode !== 'quests' && mode !== 'explore' && (
              <button
                className="link-btn text-tabs__end"
                onClick={() => onChangeVisible(new Set())}
                title="Tout masquer sur la carte"
              >
                Tout masquer
              </button>
            )}
          </div>
          )}

          <div className="sidebar__scroll">
            {mode === 'region' ? (
              regionPanel
            ) : mode === 'quests' ? (
              questPanel
            ) : mode === 'explore' ? (
              explorePanel
            ) : mode === 'prefarm' ? (
              <>
                <div className="prefarm-head">
                  <span className="eyebrow">Persos à venir</span>
                  <PanelActions panel="prefarm" onDetached={() => setMode('all')} />
                </div>
                <PrefarmPanel
                  labelTree={labelTree}
                  collected={collected}
                  globalPointsByLabel={globalPointsByLabel}
                  routeLabelIds={routeLabelIds}
                  onStartFarmRoute={onStartFarmRoute}
                  onShowLabels={onShowLabels}
                />
              </>
            ) : (
            <ul className="cat-tree">
              {filtered.map((node) => (
                <CategoryGroup
                  key={node.id}
                  node={node}
                  depth={0}
                  visibleLabelIds={visibleLabelIds}
                  expandedIds={expandedIds}
                  forceExpanded={forceExpanded}
                  leafProgress={leafProgress}
                  highlightIds={highlightIds}
                  routeLabelId={routeLabelId}
                  onToggle={handleToggle}
                  onToggleExpand={handleToggleExpand}
                  onReset={onResetLabels}
                  onLocate={onLocateLabel}
                  onToggleRoute={onToggleRoute}
                />
              ))}
              {filtered.length === 0 && (
                <li className="empty-note">
                  {trimmed
                    ? `Aucun résultat pour « ${trimmed} »`
                    : mode === 'shown'
                      ? 'Aucune catégorie affichée sur la carte.'
                      : 'Tout est terminé.'}
                </li>
              )}
            </ul>
            )}
          </div>

          <DomainToday selectedCharacter={null} onSelectCharacter={onToggleMember} />
        </>
      )}
    </aside>
  )
}
