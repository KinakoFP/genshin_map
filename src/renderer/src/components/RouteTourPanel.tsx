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

/** Above this many groups the ticks get too thin to read — show a line instead. */
const MAX_TICKS = 14

const pad = (n: number): string => String(n).padStart(2, '0')

/**
 * Slim strip along the bottom of the map for an active guided farming tour
 * (see useRouteTour): which material, which group out of how many, and manual
 * prev/next/stop as a safety net when the automatic grouping isn't right.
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
  const ticked = groupCount > 0 && groupCount <= MAX_TICKS

  return (
    <section className="route" aria-label="Itinéraire en cours">
      {node?.icon && <img src={node.icon} alt="" className="route__icon" />}
      <span className="route__label">
        <span className="eyebrow">Itinéraire</span>
        <span className="route__name">{node?.name ?? 'Itinéraire'}</span>
      </span>
      {ticked ? (
        <span className="route__ticks" aria-hidden="true">
          {Array.from({ length: groupCount }, (_, i) => (
            <span key={i} className={i <= groupIndex ? 'is-done' : undefined} />
          ))}
        </span>
      ) : (
        <span className="route__line" aria-hidden="true">
          <span
            style={{
              width: `${groupCount ? ((groupIndex + 1) / groupCount) * 100 : 0}%`
            }}
          />
        </span>
      )}
      <span className="route__count" aria-label={`Groupe ${groupIndex + 1} sur ${groupCount}`}>
        <span className="route__count-num">{pad(groupIndex + 1)}</span>
        <span className="route__count-total"> / {pad(groupCount)}</span>
      </span>
      <span className="route__controls">
        <button
          className="ghost-btn"
          onClick={onPrev}
          disabled={groupIndex === 0}
          title="Groupe précédent"
          aria-label="Groupe précédent"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M10 3.5L5.5 8l4.5 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button
          className="ghost-btn ghost-btn--accent"
          onClick={onNext}
          disabled={groupIndex >= groupCount - 1}
          title="Groupe suivant"
          aria-label="Groupe suivant"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M6 3.5L10.5 8 6 12.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button className="ghost-btn" onClick={onStop} title="Arrêter l'itinéraire" aria-label="Arrêter l'itinéraire">
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      </span>
    </section>
  )
}
