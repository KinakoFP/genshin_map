import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import type { CharacterEntry } from '../data/charactersData'
import { CharacterMaterialsPanel } from './CharacterMaterialsPanel'
import { CharacterPicker } from './CharacterPicker'
import { AscensionCalculator } from './AscensionCalculator'
import { DomainToday } from './DomainToday'

interface Progress {
  done: number
  total: number
}

function getLeafIds(node: MapLabelNode): number[] {
  if (node.children.length === 0) return [node.id]
  return node.children.flatMap(getLeafIds)
}

function filterTree(nodes: MapLabelNode[], query: string): MapLabelNode[] {
  if (!query) return nodes
  const q = query.toLocaleLowerCase()

  const filterNode = (node: MapLabelNode): MapLabelNode | null => {
    const selfMatches = node.name.toLocaleLowerCase().includes(q)
    if (node.children.length === 0) return selfMatches ? node : null

    const filteredChildren = node.children.map(filterNode).filter((n): n is MapLabelNode => n !== null)
    if (filteredChildren.length === 0 && !selfMatches) return null
    return { ...node, children: filteredChildren.length ? filteredChildren : node.children }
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

  return (
    <li className="cat-node" style={{ '--depth': depth } as CSSProperties}>
      <div
        className={`cat-row${isLeaf ? ' cat-row--leaf' : ' cat-row--group'}${highlightIds.has(node.id) ? ' cat-row--highlight' : ''}`}
      >
        {!isLeaf && (
          <button
            className={`cat-disclosure${isExpanded ? ' is-open' : ''}`}
            onClick={() => onToggleExpand(node.id)}
            aria-label={isExpanded ? 'Réduire' : 'Développer'}
          >
            <svg viewBox="0 0 10 10" width="9" height="9">
              <path d="M2 1 L7 5 L2 9" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        )}
        <label className="cat-checkbox">
          <input
            type="checkbox"
            checked={checked}
            ref={(el) => {
              if (el) el.indeterminate = indeterminate
            }}
            onChange={(e) => onToggle(leafIds, e.target.checked)}
          />
          <span className="cat-checkbox__box" />
        </label>
        {node.icon && (
          <img src={node.icon} alt="" className={`cat-icon${!isLeaf && isExpanded ? ' cat-icon--active' : ''}`} />
        )}
        {isLeaf ? (
          <span className="cat-name cat-name--locate" onClick={() => onLocate(node.id)} title="Localiser sur la carte">
            {node.name}
          </span>
        ) : (
          <span className="cat-name">{node.name}</span>
        )}
        {progress.total > 0 && (
          <span className={`cat-count${complete ? ' cat-count--done' : ''}`}>
            {progress.done}/{progress.total}
          </span>
        )}
        {isLeaf && (
          <button
            className={`cat-route${routeLabelId === node.id ? ' is-active' : ''}`}
            onClick={() => onToggleRoute(node.id)}
            title="Itinéraire de récolte optimisé (zone visible)"
          >
            <svg viewBox="0 0 16 16" width="13" height="13">
              <circle cx="3" cy="12.5" r="1.6" fill="currentColor" />
              <circle cx="13" cy="3.5" r="1.6" fill="currentColor" />
              <path
                d="M3 12.5 C 7 12.5, 5 3.5, 13 3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeDasharray="1.6 1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
        {isLeaf && (
          <button className="cat-reset" onClick={() => onReset(leafIds)} title="Réinitialiser cette catégorie">
            <svg viewBox="0 0 16 16" width="13" height="13">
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
        )}
      </div>
      {!isLeaf && (
        <div className="cat-progress-track" style={{ '--depth': depth } as CSSProperties}>
          <div className="cat-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      )}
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
  selectedCharacter,
  onSelectCharacter,
  onClearCharacter,
  routeLabelId,
  onToggleRoute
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
  selectedCharacter: CharacterEntry | null
  onSelectCharacter: (character: CharacterEntry) => void
  onClearCharacter: () => void
  routeLabelId: number | null
  onToggleRoute: (labelId: number) => void
}) {
  const [query, setQuery] = useState('')
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set())
  const [highlightIds, setHighlightIds] = useState<Set<number>>(new Set())

  useEffect(() => {
    if (!expandRequest) return
    setExpandedIds((prev) => new Set([...prev, ...expandRequest.ids]))
    setHighlightIds(new Set(expandRequest.ids))
    const timeout = setTimeout(() => setHighlightIds(new Set()), 2200)
    return () => clearTimeout(timeout)
  }, [expandRequest])

  const filtered = useMemo(() => filterTree(labelTree, query.trim()), [labelTree, query])
  const isSearching = query.trim().length > 0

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

  return (
    <aside className={`sidebar${collapsed ? ' sidebar--collapsed' : ''}`}>
      <div className="sidebar__inner">
        <CharacterPicker
          selected={selectedCharacter}
          onSelect={onSelectCharacter}
          onClear={selectedCharacter ? onClearCharacter : undefined}
        />
        {selectedCharacter ? (
          // Character mode: picking someone (here or from DomainToday) swaps
          // the whole browse view below for their farm list + full cost
          // breakdown, in place — leaving is the clear (×) button above,
          // same spot it's always been, rather than a separate close control.
          <>
            <CharacterMaterialsPanel
              character={selectedCharacter}
              labelTree={labelTree}
              globalPointsByLabel={globalPointsByLabel}
              collected={collected}
              visibleLabelIds={visibleLabelIds}
              onChangeVisible={onChangeVisible}
              onLocateLabel={onLocateLabel}
              onResetLabel={onResetLabels}
              routeLabelId={routeLabelId}
              onToggleRoute={onToggleRoute}
            />
            <AscensionCalculator key={selectedCharacter.name} character={selectedCharacter} />
          </>
        ) : (
          <>
            <DomainToday selectedCharacter={selectedCharacter} onSelectCharacter={onSelectCharacter} />
            <div className="sidebar__search">
              <svg viewBox="0 0 16 16" width="14" height="14" className="sidebar__search-icon">
                <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <path d="M11 11 L15 15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              <input
                type="text"
                placeholder="Rechercher un objet..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <ul className="cat-tree">
              {filtered.map((node) => (
                <CategoryGroup
                  key={node.id}
                  node={node}
                  depth={0}
                  visibleLabelIds={visibleLabelIds}
                  expandedIds={expandedIds}
                  forceExpanded={isSearching}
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
              {filtered.length === 0 && <li className="cat-empty">Aucun résultat pour « {query} »</li>}
            </ul>
          </>
        )}
        {overall.total > 0 && (
          <div className="sidebar__footer">
            <div className="sidebar__footer-label">
              <span>Progression totale</span>
              <span className="sidebar__footer-value">
                {overall.done} / {overall.total}
              </span>
            </div>
            <div className="cat-progress-track cat-progress-track--footer">
              <div
                className="cat-progress-fill"
                style={{ width: `${(overall.done / overall.total) * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
