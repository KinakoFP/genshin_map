import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import type { CharacterEntry } from '../data/charactersData'
import { CharacterPicker } from './CharacterPicker'
import { AscensionCalculator } from './AscensionCalculator'
import { DomainToday } from './DomainToday'
import { ProgressRing } from './ProgressRing'

interface Progress {
  done: number
  total: number
}

type FilterMode = 'all' | 'shown' | 'todo'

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
      .map((child) => (q && selfMatches ? filterTree([child], keep, '')[0] ?? null : filterNode(child)))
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
  const isRoot = depth === 0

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
    isRoot ? 'cat-row--root' : '',
    visibleCount > 0 ? 'is-on' : '',
    highlightIds.has(node.id) ? 'cat-row--highlight' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <li className="cat-node" style={{ '--depth': depth } as CSSProperties}>
      <div className={rowClass}>
        {isRoot ? (
          <ProgressRing done={progress.done} total={progress.total} icon={node.icon} />
        ) : (
          node.icon && <img src={node.icon} alt="" className="cat-icon" />
        )}

        <span className="cat-meta">
          {isLeaf ? (
            <button className="cat-name cat-name--locate" onClick={() => onLocate(node.id)} title="Localiser sur la carte">
              {node.name}
            </button>
          ) : (
            <button
              className="cat-name"
              onClick={() => onToggleExpand(node.id)}
              aria-expanded={isExpanded}
              title={isExpanded ? 'Réduire' : 'Développer'}
            >
              {node.name}
              <svg viewBox="0 0 10 10" width="9" height="9" className={`cat-chevron${isExpanded ? ' is-open' : ''}`} aria-hidden="true">
                <path d="M3 2 L7 5 L3 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          )}
          {progress.total > 0 && (
            <span className={`cat-count${complete ? ' cat-count--done' : ''}`}>
              {progress.done} sur {progress.total}
            </span>
          )}
          {!isRoot && !isLeaf && progress.total > 0 && (
            <span className="progress-track progress-track--thin">
              <span className="progress-fill" style={{ width: `${pct}%` }} />
            </span>
          )}
        </span>

        {isLeaf && (
          <span className="cat-actions">
            <button
              className={`icon-btn icon-btn--reveal${routeLabelId === node.id ? ' is-active' : ''}`}
              onClick={() => onToggleRoute(node.id)}
              title="Itinéraire de récolte optimisé (zone visible)"
              aria-label="Itinéraire de récolte"
            >
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                <circle cx="3" cy="12.5" r="1.6" fill="currentColor" />
                <circle cx="13" cy="3.5" r="1.6" fill="currentColor" />
                <path d="M3 12.5 C 7 12.5, 5 3.5, 13 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.6 1.8" strokeLinecap="round" />
              </svg>
            </button>
            <button
              className="icon-btn icon-btn--reveal"
              onClick={() => onReset(leafIds)}
              title="Réinitialiser cette catégorie"
              aria-label="Réinitialiser cette catégorie"
            >
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3.5H10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </span>
        )}

        <label className="switch" title={checked ? 'Masquer sur la carte' : 'Afficher sur la carte'}>
          <input
            type="checkbox"
            checked={checked}
            aria-label={`Afficher ${node.name}`}
            ref={(el) => {
              if (el) el.indeterminate = indeterminate
            }}
            onChange={(e) => onToggle(leafIds, e.target.checked)}
          />
          <span className="switch__track" />
        </label>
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
  const [mode, setMode] = useState<FilterMode>('all')
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set())
  const [highlightIds, setHighlightIds] = useState<Set<number>>(new Set())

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

  return (
    <aside className={`sidebar${collapsed ? ' sidebar--collapsed' : ''}`} aria-hidden={collapsed}>
      <div className="sidebar__head">
        <div className="sidebar__title-row">
          <h1 className="sidebar__title">{selectedCharacter ? 'Personnage' : 'Explorer'}</h1>
          {overall.total > 0 && (
            <span className="sidebar__overall" title={`${overall.done} sur ${overall.total} points collectés`}>
              {Math.round((overall.done / overall.total) * 100)} % complété
            </span>
          )}
        </div>
        <CharacterPicker
          selected={selectedCharacter}
          onSelect={onSelectCharacter}
          onClear={selectedCharacter ? onClearCharacter : undefined}
        />
      </div>

      <div className="sidebar__scroll">
        {selectedCharacter ? (
          // Character mode: the farm list lives in its own panel on the right
          // (see App.tsx); the sidebar holds the full cost breakdown.
          <AscensionCalculator key={selectedCharacter.name} character={selectedCharacter} />
        ) : (
          <>
            <div className="sidebar__search">
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M11 11 L14.5 14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <input
                type="text"
                placeholder="Rechercher un objet, un ennemi…"
                aria-label="Rechercher une catégorie"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button className="icon-btn" onClick={() => setQuery('')} title="Effacer" aria-label="Effacer la recherche">
                  <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true">
                    <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </div>
            <div className="chip-row" role="tablist" aria-label="Filtrer les catégories">
              <button role="tab" aria-selected={mode === 'all'} className={`chip${mode === 'all' ? ' is-active' : ''}`} onClick={() => setMode('all')}>
                Tout
              </button>
              <button role="tab" aria-selected={mode === 'shown'} className={`chip${mode === 'shown' ? ' is-active' : ''}`} onClick={() => setMode('shown')}>
                Affichés{shownCount > 0 ? ` · ${shownCount}` : ''}
              </button>
              <button role="tab" aria-selected={mode === 'todo'} className={`chip${mode === 'todo' ? ' is-active' : ''}`} onClick={() => setMode('todo')}>
                À finir
              </button>
              {shownCount > 0 && (
                <button className="chip chip--ghost" onClick={() => onChangeVisible(new Set())} title="Tout masquer sur la carte">
                  Tout masquer
                </button>
              )}
            </div>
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
                      : 'Tout est terminé, bravo.'}
                </li>
              )}
            </ul>
          </>
        )}
      </div>

      {!selectedCharacter && <DomainToday selectedCharacter={selectedCharacter} onSelectCharacter={onSelectCharacter} />}
    </aside>
  )
}
