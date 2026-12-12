import { useEffect } from 'react'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { FarmRoute } from '../lib/farmRoute'

export type MinimapChoice = 'character' | 'keep' | 'none'

/**
 * Shown when switching to the mini-map while a character is selected: follow
 * that character's farm route (specialty up to the quantity needed + world
 * bosses), or keep whatever route was running (chests, a resource…), or no
 * route at all when none was running.
 */
export function MinimapDialog({
  characterName,
  characterRoute,
  currentRoute,
  onChoose,
  onCancel
}: {
  characterName: string
  characterRoute: FarmRoute
  /** The route running now, if any. */
  currentRoute: { nodes: MapLabelNode[]; step: number; steps: number } | null
  onChoose: (choice: MinimapChoice) => void
  onCancel: () => void
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onCancel])

  return (
    <div className="mini-dialog" role="dialog" aria-modal="true" aria-labelledby="mini-dialog-title" onClick={onCancel}>
      <div className="mini-dialog__panel" onClick={(e) => e.stopPropagation()}>
        <span className="eyebrow">Mini-carte</span>
        <h2 id="mini-dialog-title" className="mini-dialog__title">
          Quel itinéraire suivre ?
        </h2>

        <button className="mini-dialog__choice" onClick={() => onChoose('character')} autoFocus>
          <span className="mini-dialog__icons">
            {characterRoute.parts.slice(0, 3).map((p) => p.node.icon && <img key={p.node.id} src={p.node.icon} alt="" />)}
          </span>
          <span className="mini-dialog__text">
            <span className="mini-dialog__name">Route de {characterName}</span>
            <span className="mini-dialog__desc">
              {characterRoute.parts.map((p) => (p.count ? `${p.node.name} ×${p.count}` : p.node.name)).join(' · ')}
            </span>
          </span>
        </button>

        {currentRoute ? (
          <button className="mini-dialog__choice" onClick={() => onChoose('keep')}>
            <span className="mini-dialog__icons">
              {currentRoute.nodes.slice(0, 3).map((n) => n.icon && <img key={n.id} src={n.icon} alt="" />)}
            </span>
            <span className="mini-dialog__text">
              <span className="mini-dialog__name">Garder l’itinéraire en cours</span>
              <span className="mini-dialog__desc">
                {currentRoute.nodes.map((n) => n.name).join(' · ')} · étape {currentRoute.step} / {currentRoute.steps}
              </span>
            </span>
          </button>
        ) : (
          <button className="mini-dialog__choice" onClick={() => onChoose('none')}>
            <span className="mini-dialog__icons mini-dialog__icons--empty" />
            <span className="mini-dialog__text">
              <span className="mini-dialog__name">Juste la carte</span>
              <span className="mini-dialog__desc">Sans itinéraire, centrée là où tu regardes.</span>
            </span>
          </button>
        )}

        <button className="link-btn mini-dialog__cancel" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  )
}
