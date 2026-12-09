import type L from 'leaflet'

/** Bottom tool dock: zoom, reframe, map contrast, window opacity, tiles, refresh. */
export function MapDock({
  map,
  contrast,
  onContrastChange,
  opacity,
  onOpacityChange,
  onOpenTileFolder,
  onResetZoom,
  onRefresh,
  loading
}: {
  map: L.Map | null
  contrast: number
  onContrastChange: (value: number) => void
  opacity: number
  onOpacityChange: (value: number) => void
  onOpenTileFolder: () => void
  onResetZoom: () => void
  onRefresh: () => void
  loading: boolean
}) {
  return (
    <div className="dock">
      <button className="dock__btn" onClick={() => map?.zoomOut()} disabled={!map} title="Dézoomer" aria-label="Dézoomer">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <button className="dock__btn" onClick={() => map?.zoomIn()} disabled={!map} title="Zoomer" aria-label="Zoomer">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <button className="dock__btn" onClick={onResetZoom} disabled={!map} title="Recadrer la vue" aria-label="Recadrer la vue">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <span className="dock__sep" />

      <label className="dock__slider">
        <span>Contraste</span>
        <input
          type="range"
          className="glass-slider"
          min={0}
          max={100}
          value={contrast}
          onChange={(e) => onContrastChange(Number(e.target.value))}
        />
      </label>
      <label className="dock__slider">
        <span>Opacité</span>
        <input
          type="range"
          className="glass-slider"
          min={0.3}
          max={1}
          step={0.05}
          value={opacity}
          onChange={(e) => onOpacityChange(Number(e.target.value))}
        />
      </label>

      <span className="dock__sep" />

      <button className="dock__btn" onClick={onOpenTileFolder} title="Ouvrir le dossier de tuiles personnalisées" aria-label="Dossier de tuiles">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M1.5 4.5c0-.6.4-1 1-1h3l1.2 1.5h6.3c.6 0 1 .4 1 1v6c0 .6-.4 1-1 1h-10.5c-.6 0-1-.4-1-1v-7.5Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      </button>
      <button className="dock__btn" onClick={onRefresh} disabled={loading} title="Rafraîchir les données HoYoLAB" aria-label="Rafraîchir les données">
        <svg viewBox="0 0 16 16" width="16" height="16" className={loading ? 'spin' : undefined} aria-hidden="true">
          <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3.5H10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  )
}
