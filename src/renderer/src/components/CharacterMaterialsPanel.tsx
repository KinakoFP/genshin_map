import type { CSSProperties } from 'react'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import type { CharacterEntry } from '../data/charactersData'
import { getFarmLabelIds } from '../lib/characterMatch'
import { elementColor as getElementColor } from '../lib/elements'
import { getTalentBookDayLabels } from '../lib/domainToday'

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

  const days = getTalentBookDayLabels(character.name)
  const allShown = rows.length > 0 && rows.every((r) => visibleLabelIds.has(r.node.id))
  const toggleAll = (): void => {
    const next = new Set(visibleLabelIds)
    for (const r of rows) {
      if (allShown) next.delete(r.node.id)
      else next.add(r.node.id)
    }
    onChangeVisible(next)
  }

  return (
    <section
      className="farm-panel"
      aria-label={`Où farmer pour ${character.name}`}
      style={{ '--element-color': elementColor } as CSSProperties}
    >
      <div className="farm-panel__head">
        <h2 className="farm-panel__title">Où farmer</h2>
        {days.length > 0 && <span className="farm-panel__sub">Livres d’aptitude : {days.join(', ')}</span>}
      </div>

      {rows.length === 0 ? (
        <p className="empty-note">Aucune ressource cartographiée pour ce personnage.</p>
      ) : (
        <ol className="farm-panel__list">
          {rows.map(({ node, total, done }, index) => {
            const pct = total > 0 ? (done / total) * 100 : 0
            const complete = total > 0 && done === total
            const checked = visibleLabelIds.has(node.id)
            return (
              <li key={node.id} className={`farm-row${checked ? ' is-on' : ''}`}>
                <span className="farm-row__num">{index + 1}</span>
                <span className="farm-row__icon">{node.icon && <img src={node.icon} alt="" />}</span>
                <span className="farm-row__meta">
                  <button
                    className="farm-row__name"
                    onClick={() => onLocateLabel(node.id)}
                    title="Localiser sur la carte"
                  >
                    {node.name}
                  </button>
                  <span className={`farm-row__count${complete ? ' is-complete' : ''}`}>
                    {done} / {total} ramassés
                  </span>
                </span>
                <button
                  className="ghost-btn ghost-btn--sm reveal"
                  onClick={() => onResetLabel([node.id])}
                  title="Réinitialiser cette ressource"
                  aria-label="Réinitialiser cette ressource"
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
                  className={`ghost-btn ghost-btn--outlined${routeLabelId === node.id ? ' is-active' : ''}`}
                  onClick={() => onToggleRoute(node.id)}
                  title="Itinéraire de récolte optimisé (zone visible)"
                  aria-label={`Itinéraire vers ${node.name}`}
                >
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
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
                <label className="check" title={checked ? 'Masquer sur la carte' : 'Afficher sur la carte'}>
                  <input
                    type="checkbox"
                    checked={checked}
                    aria-label={`Afficher ${node.name}`}
                    onChange={(e) => toggleVisible(node.id, e.target.checked)}
                  />
                  <span className="check__box" aria-hidden="true" />
                </label>
                <span className="farm-row__rule" aria-hidden="true">
                  <span className={complete ? 'is-complete' : undefined} style={{ width: `${pct}%` }} />
                </span>
              </li>
            )
          })}
        </ol>
      )}

      {rows.length > 0 && (
        <div className="farm-panel__foot">
          <button className="outline-btn" onClick={toggleAll}>
            {allShown ? 'Tout masquer sur la carte' : 'Tout afficher sur la carte'}
          </button>
        </div>
      )}
    </section>
  )
}
