import type { MapLabelNode } from '../../../shared/mapTypes'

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

/**
 * Floating progress/controls strip for an active guided farming tour (see
 * useRouteTour) — which material, which group out of how many, and manual
 * prev/next/stop as a safety net in case the automatic proximity grouping
 * doesn't match what the player actually wants to do.
 */
export function RouteTourPanel({
  labelTree,
  labelId,
  groupIndex,
  groupCount,
  onPrev,
  onNext,
  onStop
}: {
  labelTree: MapLabelNode[]
  labelId: number
  groupIndex: number
  groupCount: number
  onPrev: () => void
  onNext: () => void
  onStop: () => void
}) {
  const node = findNodeById(labelTree, labelId)

  return (
    <div className="route-tour">
      <div className="route-tour__panel">
        {node?.icon && <img src={node.icon} alt="" className="route-tour__icon" />}
        <span className="route-tour__label">
          <span className="route-tour__name">{node?.name ?? 'Itinéraire'}</span>
          <span className="route-tour__progress">
            GROUPE {groupIndex + 1} / {groupCount}
          </span>
        </span>
        <div className="route-tour__divider" />
        <button className="route-tour__btn" onClick={onPrev} disabled={groupIndex === 0} title="Groupe précédent">
          <svg viewBox="0 0 16 16" width="12" height="12">
            <path
              d="M9.5 3 L4.5 8 L9.5 13"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button
          className="route-tour__btn"
          onClick={onNext}
          disabled={groupIndex >= groupCount - 1}
          title="Groupe suivant"
        >
          <svg viewBox="0 0 16 16" width="12" height="12">
            <path
              d="M6.5 3 L11.5 8 L6.5 13"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button className="route-tour__btn route-tour__btn--stop" onClick={onStop} title="Arrêter l'itinéraire">
          <svg viewBox="0 0 16 16" width="12" height="12">
            <path d="M3 3 L13 13 M13 3 L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  )
}
