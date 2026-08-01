import type { CSSProperties } from 'react'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import type { CharacterEntry } from '../data/charactersData'
import { getFarmLabelIds } from '../lib/characterMatch'

const ELEMENT_COLOR: Record<string, string> = {
  Pyro: '#ef7a4b',
  Hydro: '#4cc2f1',
  Anémo: '#7ddcc0',
  Électro: '#c186e8',
  Dendro: '#a8c93a',
  Cryo: '#9fdcf0',
  Géo: '#e8c04c',
  Aucun: '#9a9186'
}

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
  const elementColor = ELEMENT_COLOR[character.element] ?? '#c9a15c'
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
    <div className="char-materials" style={{ '--element-color': elementColor } as CSSProperties}>
      {rows.length === 0 && (
        <p className="char-materials__empty">Aucune ressource cartographiée pour ce personnage.</p>
      )}

      {rows.length > 0 && (
        <ul className="char-materials__list">
          {rows.map(({ node, total, done }) => {
            const pct = total > 0 ? (done / total) * 100 : 0
            const complete = total > 0 && done === total
            const checked = visibleLabelIds.has(node.id)
            return (
              <li key={node.id} className="char-materials__row">
                <label className="char-materials__checkbox">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => toggleVisible(node.id, e.target.checked)}
                  />
                  <span className="char-materials__checkbox-box" />
                </label>
                {node.icon && <img src={node.icon} alt="" className="char-materials__icon" />}
                <span className="char-materials__row-meta">
                  <span
                    className="char-materials__row-name"
                    onClick={() => onLocateLabel(node.id)}
                    title="Localiser sur la carte"
                  >
                    {node.name}
                  </span>
                  <span className="char-materials__progress-track">
                    <span
                      className={`char-materials__progress-fill${complete ? ' is-complete' : ''}`}
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                </span>
                <span className={`char-materials__count${complete ? ' is-complete' : ''}`}>
                  {done}/{total}
                </span>
                <button
                  className={`char-materials__route${routeLabelId === node.id ? ' is-active' : ''}`}
                  onClick={() => onToggleRoute(node.id)}
                  title="Itinéraire de récolte optimisé (zone visible)"
                >
                  <svg viewBox="0 0 16 16" width="12" height="12">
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
                <button
                  className="char-materials__reset"
                  onClick={() => onResetLabel([node.id])}
                  title="Réinitialiser cette ressource"
                >
                  <svg viewBox="0 0 16 16" width="12" height="12">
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
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
