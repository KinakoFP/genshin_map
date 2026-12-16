import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Detached, PanelName } from '../api'

/** Set inside a detached window (PanelWindow.tsx): which panel it holds. */
export const DetachedPanel = createContext<PanelName | null>(null)

const NONE: Detached = { panels: [], mainVisible: true }

/** Panels in their own window, and whether the map is on screen. */
export function useDetached(): Detached {
  const [state, setState] = useState<Detached>(NONE)
  useEffect(() => {
    window.api.getDetached().then(setState, () => {})
    return window.api.onDetachedChange(setState)
  }, [])
  return state
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
const DETACH = 'M6.5 3.5h-3a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3M9.5 2.5h4v4M13.5 2.5 7.5 8.5'
const ATTACH = 'M2.5 3.5h11v9h-11ZM6.5 3.5v9M12 8H8.8M10.3 6.3 8.6 8l1.7 1.7'
const MAP = 'M2.5 4.5 6 3l4 1.5L13.5 3v8.5L10 13l-4-1.5L2.5 13ZM6 3v8.5M10 4.5V13'

/**
 * « Détacher »: asks whether the map stays on screen, then puts the panel in
 * its own window. In that window: « Rattacher » and showing or hiding the map.
 */
export function PanelActions({ panel, onDetached }: { panel: PanelName; onDetached?: () => void }) {
  const inWindow = useContext(DetachedPanel) !== null
  const [asking, setAsking] = useState(false)
  if (inWindow) return <WindowActions panel={panel} />
  const detach = (keepMain: boolean): void => {
    setAsking(false)
    void window.api.detachPanel(panel, keepMain).then(onDetached, () => {})
  }
  return (
    <>
      <button
        className="ghost-btn ghost-btn--sm"
        onClick={() => setAsking(true)}
        title="Détacher dans sa propre fenêtre"
        aria-label="Détacher dans sa propre fenêtre"
      >
        <Icon d={DETACH} />
      </button>
      {asking && (
        <div className="detach-ask" role="dialog" aria-label="Détacher la fenêtre">
          <p className="detach-ask__title">Garder aussi la carte à l’écran ?</p>
          <p className="detach-ask__text">Tu pourras la masquer ou la rouvrir à tout moment depuis la fenêtre détachée.</p>
          <div className="detach-ask__row">
            <button className="btn-primary" onClick={() => detach(true)}>
              Garder la carte
            </button>
            <button className="outline-btn" onClick={() => detach(false)}>
              Masquer la carte
            </button>
            <button className="link-btn" onClick={() => setAsking(false)} aria-label="Fermer sans détacher">
              Annuler
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function WindowActions({ panel }: { panel: PanelName }) {
  const { mainVisible } = useDetached()
  const map = mainVisible ? 'Masquer la carte' : 'Afficher la carte'
  return (
    <>
      <button
        className={`ghost-btn ghost-btn--sm${mainVisible ? ' is-on' : ''}`}
        onClick={() => window.api.setMainVisible(!mainVisible)}
        title={map}
        aria-label={map}
        aria-pressed={mainVisible}
      >
        <Icon d={MAP} />
      </button>
      <button
        className="ghost-btn ghost-btn--sm"
        onClick={() => window.api.attachPanel(panel)}
        title="Rattacher à la fenêtre principale"
        aria-label="Rattacher à la fenêtre principale"
      >
        <Icon d={ATTACH} />
      </button>
    </>
  )
}

/** A panel's title bar: what it holds, then detach / attach and close. */
export function PanelHead({
  panel,
  onClose,
  closeLabel,
  children
}: {
  panel: PanelName
  onClose: () => void
  closeLabel: string
  children: ReactNode
}) {
  return (
    <header className="showcase__head panel-drag">
      {children}
      <span className="showcase__actions">
        <PanelActions panel={panel} onDetached={onClose} />
        <button className="ghost-btn ghost-btn--sm" data-pad-close onClick={onClose} title="Fermer" aria-label={closeLabel}>
          ✕
        </button>
      </span>
    </header>
  )
}
