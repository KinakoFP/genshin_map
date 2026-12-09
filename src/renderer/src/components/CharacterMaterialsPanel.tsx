import type { CSSProperties } from 'react'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import type { CharacterEntry } from '../data/charactersData'
import { getFarmLabelIds } from '../lib/characterMatch'
import { elementColor as getElementColor } from '../lib/elements'

function findNodeById(nodes: MapLabelNode[], id: number): MapLabelNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    if (node.children.length) {
      const found = findNodeById(node.children, id)
      if (found) return found
    }
  }
  return null
}

export function CharacterMaterialsPanel({
  character,
  labelTree,
  globalPointsByLabel,
  collected,
  visibleLabelIds,
  onChangeVisible,
  onLocateLabel,
  onResetLabel,
  routeLabelId,
  onToggleRoute
}: {
  character: CharacterEntry
  labelTree: MapLabelNode[]
  /** label_id -> every point for it across every map — see hooks/useAllMapsData.ts. */
  globalPointsByLabel: Map<number, GlobalPoint[]>
  collected: Set<number>
  visibleLabelIds: Set<number>
  onChangeVisible: (next: Set<number>) => void
  onLocateLabel: (labelId: number) => void
  onResetLabel: (labelIds: number[]) => void
  routeLabelId: number | null
  onToggleRoute: (labelId: number) => void
}) {
  const elementColor = getElementColor(character.element)
  const farmIds = getFarmLabelIds(character, labelTree)
  const rows = farmIds
    .map((id) => {
      const node = findNodeById(labelTree, id)
      if (!node) return null
      const entries = globalPointsByLabel.get(id) ?? []
      const done = entries.filter(({ point }) => collected.has(point.id)).length
      return { node, total: entries.length, done }
    })
    .filter((r): r is { node: MapLabelNode; total: number; done: number } => r !== null)

  const toggleVisible = (id: number, show: boolean): void => {
    const next = new Set(visibleLabelIds)
    if (show) next.add(id)
    else next.delete(id)
    onChangeVisible(next)
  }

  return (
    <section className="farm-panel" aria-label={`Farmer pour ${character.name}`} style={{ '--element-color': elementColor } as CSSProperties}>
      <div className="farm-panel__head">
        <h2 className="section-title">Farmer pour {character.name}</h2>
        {rows.length > 0 && (
          <button
            className="link-btn"
            onClick={() => {
              const allShown = rows.every((r) => visibleLabelIds.has(r.node.id))
              const next = new Set(visibleLabelIds)
              for (const r of rows) {
                if (allShown) next.delete(r.node.id)
                else next.add(r.node.id)
              }
              onChangeVisible(next)
            }}
          >
            {rows.every((r) => visibleLabelIds.has(r.node.id)) ? 'Tout masquer' : 'Tout afficher'}
          </button>
        )}
      </div>
      {rows.length === 0 && (
        <p className="empty-note">Aucune ressource cartographiée pour ce personnage.</p>
      )}

      {rows.length > 0 && (
        <ul className="farm-panel__list">
          {rows.map(({ node, total, done }) => {
            const pct = total > 0 ? (done / total) * 100 : 0
            const complete = total > 0 && done === total
            const checked = visibleLabelIds.has(node.id)
            return (
              <li key={node.id} className={`farm-row${checked ? ' is-on' : ''}`}>
                <span className="farm-row__icon">{node.icon && <img src={node.icon} alt="" />}</span>
                <span className="farm-row__meta">
                  <button className="farm-row__name" onClick={() => onLocateLabel(node.id)} title="Localiser sur la carte">
                    {node.name}
                  </button>
                  <span className={`farm-row__count${complete ? ' is-complete' : ''}`}>
                    {done} / {total}
                  </span>
                  <span className="progress-track progress-track--thin">
                    <span className={`progress-fill progress-fill--element${complete ? ' is-complete' : ''}`} style={{ width: `${pct}%` }} />
                  </span>
                </span>
                <button
                  className="icon-btn icon-btn--reveal"
                  onClick={() => onResetLabel([node.id])}
                  title="Réinitialiser cette ressource"
                  aria-label="Réinitialiser cette ressource"
                >
                  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                    <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3.5H10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  className={`icon-btn icon-btn--boxed${routeLabelId === node.id ? ' is-active' : ''}`}
                  onClick={() => onToggleRoute(node.id)}
                  title="Itinéraire de récolte optimisé (zone visible)"
                  aria-label="Itinéraire de récolte"
                >
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <circle cx="3" cy="12.5" r="1.6" fill="currentColor" />
                    <circle cx="13" cy="3.5" r="1.6" fill="currentColor" />
                    <path d="M3 12.5 C 7 12.5, 5 3.5, 13 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.6 1.8" strokeLinecap="round" />
                  </svg>
                </button>
                <label className="switch" title={checked ? 'Masquer sur la carte' : 'Afficher sur la carte'}>
                  <input type="checkbox" checked={checked} aria-label={`Afficher ${node.name}`} onChange={(e) => toggleVisible(node.id, e.target.checked)} />
                  <span className="switch__track" />
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
