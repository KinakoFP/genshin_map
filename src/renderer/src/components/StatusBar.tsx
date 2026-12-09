/**
 * Compact cluster in the top-right corner: panel toggle, click-through status
 * and window controls. The rest of the top edge is an invisible drag band
 * (`.app-drag-region`: Electron reads the CSS app-region, the Tauri shim
 * starts a native drag on mousedown inside it).
 */
export function StatusBar({
  sidebarOpen,
  onToggleSidebar,
  interactive
}: {
  sidebarOpen: boolean
  onToggleSidebar: () => void
  interactive: boolean
}) {
  return (
    <>
      <div className="app-drag-region drag-band" />
      <div className="statusbar">
        <button
          className={`statusbar__btn${sidebarOpen ? '' : ' is-off'}`}
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Masquer le panneau' : 'Afficher le panneau'}
          aria-label={sidebarOpen ? 'Masquer le panneau' : 'Afficher le panneau'}
          aria-pressed={sidebarOpen}
        >
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
            <rect x="2" y="2.5" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M6.5 2.5v11" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </button>
        <span className="statusbar__sep" />
        {/* Not clickable on purpose: once click-through is on, clicks pass
            through the window, so only the global Alt+G shortcut toggles it. */}
        <span className={`statusbar__status${interactive ? '' : ' is-off'}`} title="Basculer avec Alt+G">
          <span className="statusbar__dot" />
          {interactive ? 'Interactif' : 'Traversant'}
          <kbd>Alt G</kbd>
        </span>
        <span className="statusbar__sep" />
        <button
          className="statusbar__btn"
          onClick={() => window.api.minimizeWindow()}
          title="Réduire"
          aria-label="Réduire"
        >
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
        <button
          className="statusbar__btn statusbar__btn--close"
          onClick={() => window.api.closeWindow()}
          title="Fermer"
          aria-label="Fermer"
        >
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </>
  )
}
