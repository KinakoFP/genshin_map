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

/** Above this many groups, individual segments get too thin to read — show a bar. */
const MAX_SEGMENTS = 16

/**
 * Floating card for an active guided farming tour (see useRouteTour) — which
 * material, which group out of how many, and manual prev/next/stop as a
 * safety net when the automatic proximity grouping isn't what the player wants.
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
  const segmented = groupCount > 0 && groupCount <= MAX_SEGMENTS

  return (
    <section className="route-tour" aria-label="Itinéraire en cours">
      <div className="route-tour__head">
        <span className="eyebrow eyebrow--accent">Itinéraire en cours</span>
        <button className="icon-btn" onClick={onStop} title="Arrêter l'itinéraire" aria-label="Arrêter l'itinéraire">
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="route-tour__title">
        {node?.icon && <img src={node.icon} alt="" />}
        <span>{node?.name ?? 'Itinéraire'}</span>
      </div>
      {segmented ? (
        <div className="route-tour__segments">
          {Array.from({ length: groupCount }, (_, i) => (
            <span key={i} className={i <= groupIndex ? 'is-done' : undefined} />
          ))}
        </div>
      ) : (
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${groupCount ? ((groupIndex + 1) / groupCount) * 100 : 0}%` }} />
        </div>
      )}
      <div className="route-tour__controls">
        <span className="route-tour__count">
          Groupe {groupIndex + 1} sur {groupCount}
        </span>
        <button className="pill-btn" onClick={onPrev} disabled={groupIndex === 0}>
          Précédent
        </button>
        <button className="pill-btn pill-btn--primary" onClick={onNext} disabled={groupIndex >= groupCount - 1}>
          Suivant
        </button>
      </div>
    </section>
  )
}
