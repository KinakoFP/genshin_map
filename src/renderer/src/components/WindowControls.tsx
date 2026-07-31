/**
 * Custom traffic-light-style window controls. The overlay window is
 * frameless on every platform (see main/overlay.ts) — there's no native
 * close/minimize to fall back on, so these stand in for them, styled after
 * the macOS convention (red = close, yellow = minimize) since that's the
 * mental model most directly requested.
 */
export function WindowControls() {
  return (
    <div className="window-controls">
      <button
        className="window-controls__btn window-controls__btn--close"
        onClick={() => window.api.closeWindow()}
        title="Fermer"
      >
        <svg viewBox="0 0 8 8" width="6" height="6">
          <path d="M1 1 L7 7 M7 1 L1 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
      <button
        className="window-controls__btn window-controls__btn--minimize"
        onClick={() => window.api.minimizeWindow()}
        title="Réduire"
      >
        <svg viewBox="0 0 8 8" width="6" height="6">
          <line x1="1" y1="4" x2="7" y2="4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}
