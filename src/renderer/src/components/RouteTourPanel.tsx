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
  labelIds,
  targets,
  routeAvailable,
  groupIndex,
  groupCount,
  onPrev,
  onNext,
  onStop,
  onDone,
  autoAdvance,
  onToggleAutoAdvance,
  teleport = null
}: {
  labelTree: MapLabelNode[]
  labelIds: number[]
  /** Quantity goals per label (calculator tours), see useRouteTour. */
  targets: Record<number, number>
  routeAvailable: Record<number, number>
  groupIndex: number
  groupCount: number
  onPrev: () => void
  onNext: () => void
  onStop: () => void
  /** Marks the whole group collected; the tour then moves on by itself. */
  onDone: () => void
  autoAdvance: boolean
  onToggleAutoAdvance: () => void
  /** Where to teleport before this group (lib/teleport.ts). */
  teleport?: { name: string; index: number; count: number; onFly: () => void; onOther: () => void } | null
}) {
  const nodes = labelIds.map((id) => findNodeById(labelTree, id)).filter((n): n is MapLabelNode => n !== null)
  const node = nodes[0]
  const name = nodes.length > 1 ? `${node.name} + ${nodes.length - 1}` : (node?.name ?? 'Itinéraire')
  const ticked = groupCount > 0 && groupCount <= MAX_TICKS
  // "Objectif" line for capped specialties: how many the tour can actually
  // deliver vs how many the calculator asked for.
  const goals = nodes
    .filter((n) => targets[n.id] !== undefined)
    .map((n) => ({ n, want: targets[n.id], onRoute: routeAvailable[n.id] ?? 0 }))

  return (
    <section className="route" aria-label="Itinéraire en cours">
      <span className="route__icons">
        {nodes.slice(0, 3).map((n) => n.icon && <img key={n.id} src={n.icon} alt="" className="route__icon" />)}
      </span>
      <span className="route__label">
        <span className="eyebrow">Itinéraire</span>
        <span className="route__name" title={nodes.map((n) => n.name).join(', ')}>
          {name}
        </span>
        {teleport && (
          <span className="route__tp">
            <button className="route__tp-go" onClick={teleport.onFly} title="Montrer ce téléporteur sur la carte">
              <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
                <path d="M8 1.5 12 6 8 14.5 4 6z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
              Départ : {teleport.name}
              {teleport.index === 0 ? ' (le moins de marche)' : ` (option ${teleport.index + 1})`}
            </button>
            {teleport.count > 1 && (
              <button
                className="link-btn route__tp-other"
                onClick={teleport.onOther}
                title="Si ce téléporteur n'est pas encore débloqué"
              >
                autre
              </button>
            )}
          </span>
        )}
        {goals.map(({ n, want, onRoute }) => (
          <span key={n.id} className={`route__goal${onRoute < want ? ' is-short' : ''}`}>
            Objectif {want} · {Math.min(onRoute, want)} sur le trajet
            {onRoute < want ? ` · ${Math.ceil(want / Math.max(onRoute, 1))} passages (réapparition)` : ''}
          </span>
        ))}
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
      <button
        className={`route__auto${autoAdvance ? ' is-on' : ''}`}
        onClick={onToggleAutoAdvance}
        aria-pressed={autoAdvance}
        title={
          autoAdvance
            ? 'Passage automatique activé : le groupe suivant arrive dès que celui-ci est ramassé'
            : 'Passage automatique désactivé'
        }
      >
        Auto
      </button>
      <span className="route__controls">
        <button
          className="outline-btn route__done"
          onClick={onDone}
          title="Tout cocher dans ce groupe et passer au suivant (Alt+↓)"
        >
          Groupe fait
        </button>
        <button
          className="ghost-btn"
          onClick={onPrev}
          disabled={groupIndex === 0}
          title="Groupe précédent (Alt+←)"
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
          title="Groupe suivant (Alt+→)"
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
