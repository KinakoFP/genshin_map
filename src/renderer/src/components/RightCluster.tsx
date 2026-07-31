import type { AreaLabel } from '../../../shared/mapTypes'
import { RegionSelector } from './RegionSelector'

export function RightCluster({
  areas,
  onSelectRegion,
  onSwitchMap,
  isOnSubmap,
  onReturnToTeyvat,
  interactive,
  contrast,
  onContrastChange,
  opacity,
  onOpacityChange,
  onOpenTileFolder,
  onResetZoom,
  onRefresh,
  loading
}: {
  areas: AreaLabel[]
  onSelectRegion: (area: AreaLabel) => void
  onSwitchMap: (mapId: number) => void
  isOnSubmap: boolean
  onReturnToTeyvat: () => void
  interactive: boolean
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
    <div className="right-cluster">
      <RegionSelector
        areas={areas}
        onSelectRegion={onSelectRegion}
        onSwitchMap={onSwitchMap}
        isOnSubmap={isOnSubmap}
        onReturnToTeyvat={onReturnToTeyvat}
      />

      {/* Non cliquable : une fois le clic traversant actif, les clics passent
          à travers la fenêtre, donc un bouton UI ne peut pas le désactiver.
          Seul Alt+G (raccourci global) contrôle cet état. */}
      <div className={`interactive-pill${interactive ? '' : ' interactive-pill--off'}`}>
        <span className="interactive-pill__dot" />
        <span>Interactif</span>
        <kbd>Alt+G</kbd>
      </div>

      <div className="contrast-row">
        <span className="contrast-row__icon">◐</span>
        <input
          type="range"
          className="teyvat-slider"
          min={0}
          max={100}
          value={contrast}
          onChange={(e) => onContrastChange(Number(e.target.value))}
          title="Contraste de la carte"
        />
        <button className="chip-icon-btn" onClick={onOpenTileFolder} title="Ouvrir le dossier de tuiles personnalisées">
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path
              d="M1.5 4.5c0-.6.4-1 1-1h3l1.2 1.5h6.3c.6 0 1 .4 1 1v6c0 .6-.4 1-1 1h-10.5c-.6 0-1-.4-1-1v-7.5Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button className="chip-icon-btn" onClick={onResetZoom} title="Recadrer la vue">
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path
              d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button className="chip-icon-btn" onClick={onRefresh} disabled={loading} title="Rafraîchir les données HoYoLAB">
          <svg viewBox="0 0 16 16" width="14" height="14" className={loading ? 'spin' : undefined}>
            <path
              d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3.5H10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>

      <div className="contrast-row">
        <svg viewBox="0 0 16 16" width="14" height="14" className="contrast-row__icon">
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 2 A6 6 0 0 1 8 14 Z" fill="currentColor" opacity="0.6" />
        </svg>
        <input
          type="range"
          className="teyvat-slider"
          min={0.3}
          max={1}
          step={0.05}
          value={opacity}
          onChange={(e) => onOpacityChange(Number(e.target.value))}
          title="Opacité de la fenêtre"
        />
      </div>
    </div>
  )
}
