import type { AreaLabel } from '../../../shared/mapTypes'
import { RegionSelector } from './RegionSelector'

/**
 * Single command bar across the top: sidebar toggle + brand, region jump,
 * the click-through status pill and the window controls. The empty middle
 * stretch is the window's drag handle (`.app-drag-region` — Electron reads
 * the CSS app-region, the Tauri shim starts a native drag on mousedown).
 */
export function TopBar({
  sidebarOpen,
  onToggleSidebar,
  areas,
  currentMapId,
  onSelectRegion,
  isOnSubmap,
  onReturnToTeyvat,
  interactive
}: {
  sidebarOpen: boolean
  onToggleSidebar: () => void
  areas: AreaLabel[]
  currentMapId: number
  onSelectRegion: (area: AreaLabel) => void
  isOnSubmap: boolean
  onReturnToTeyvat: () => void
  interactive: boolean
}) {
  return (
    <header className="topbar">
      <button
        className={`glass-btn${sidebarOpen ? ' is-active' : ''}`}
        onClick={onToggleSidebar}
        title={sidebarOpen ? 'Masquer le panneau' : 'Afficher le panneau'}
        aria-label={sidebarOpen ? 'Masquer le panneau' : 'Afficher le panneau'}
      >
        <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
          <rect x="2.5" y="3" width="13" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M7 3v12" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>

      <div className="topbar__brand app-drag-region">
        <svg viewBox="0 0 22 22" width="20" height="20" aria-hidden="true">
          <path d="M11 2l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        <span>Teyvat</span>
      </div>

      <RegionSelector
        areas={areas}
        currentMapId={currentMapId}
        onSelectRegion={onSelectRegion}
        isOnSubmap={isOnSubmap}
        onReturnToTeyvat={onReturnToTeyvat}
      />

      <div className="topbar__spacer app-drag-region" />

      {/* Not clickable on purpose: once click-through is on, clicks pass
          through the window, so only the global Alt+G shortcut toggles it. */}
      <div className={`interactive-pill${interactive ? '' : ' interactive-pill--off'}`}>
        <span className="interactive-pill__dot" />
        <span>{interactive ? 'Interactif' : 'Traversant'}</span>
        <kbd>Alt+G</kbd>
      </div>

      <button className="glass-btn" onClick={() => window.api.minimizeWindow()} title="Réduire" aria-label="Réduire">
        <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
          <path d="M3 7h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <button className="glass-btn glass-btn--danger" onClick={() => window.api.closeWindow()} title="Fermer" aria-label="Fermer">
        <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
          <path d="M4 4l6 6M10 4l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </header>
  )
}
