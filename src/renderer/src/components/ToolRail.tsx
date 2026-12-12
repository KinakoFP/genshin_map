import { useEffect, useRef, useState, type ReactNode } from 'react'
import type L from 'leaflet'

type Popover = 'contrast' | 'opacity' | null

function RailButton({
  label,
  onClick,
  disabled,
  active,
  children
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  active?: boolean
  children: ReactNode
}) {
  return (
    <button
      className={`rail__btn${active ? ' is-active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
    >
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
        {children}
      </svg>
    </button>
  )
}

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.3,
  strokeLinecap: 'round',
  strokeLinejoin: 'round'
} as const

/**
 * Vertical tool rail on the right edge: zoom, reframe, map contrast and window
 * opacity (each opening a small slider beside the rail), tiles folder, refresh.
 */
export function ToolRail({
  map,
  contrast,
  onContrastChange,
  opacity,
  onOpacityChange,
  onOpenTileFolder,
  onResetZoom,
  onRefresh,
  loading,
  minimap,
  onToggleMinimap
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
  minimap: boolean
  onToggleMinimap: () => void
}) {
  const [popover, setPopover] = useState<Popover>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!popover) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setPopover(null)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setPopover(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [popover])

  const toggle = (p: Exclude<Popover, null>): void => setPopover((cur) => (cur === p ? null : p))

  return (
    <div className="rail" ref={ref}>
      <nav className="rail__stack" aria-label="Outils de la carte">
        <RailButton label="Zoomer" onClick={() => map?.zoomIn()} disabled={!map}>
          <path d="M8 3.5v9M3.5 8h9" {...stroke} />
        </RailButton>
        <RailButton label="Dézoomer" onClick={() => map?.zoomOut()} disabled={!map}>
          <path d="M3.5 8h9" {...stroke} />
        </RailButton>
        <span className="rail__sep" />
        <RailButton label="Recadrer la vue" onClick={onResetZoom} disabled={!map}>
          <path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" {...stroke} />
        </RailButton>
        <RailButton label="Contraste de la carte" onClick={() => toggle('contrast')} active={popover === 'contrast'}>
          <path d="M8 2.5a5.5 5.5 0 1 0 0 11zM8 2.5a5.5 5.5 0 0 1 0 11" {...stroke} />
        </RailButton>
        <RailButton label="Opacité de la fenêtre" onClick={() => toggle('opacity')} active={popover === 'opacity'}>
          <path d="M8 2.5c2.5 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1.5-4 4-7z" {...stroke} />
        </RailButton>
        <RailButton label="Mini-carte (Alt+M)" onClick={onToggleMinimap} active={minimap}>
          <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" {...stroke} />
          <rect x="8" y="3.8" width="4.2" height="4.2" rx="0.8" fill="currentColor" />
        </RailButton>
        <span className="rail__sep" />
        <RailButton label="Ouvrir le dossier de tuiles personnalisées" onClick={onOpenTileFolder}>
          <path d="M2 4.5h4l1.2 1.5H14v6.5H2z" {...stroke} />
        </RailButton>
        <RailButton label="Rafraîchir les données HoYoLAB" onClick={onRefresh} disabled={loading}>
          <g className={loading ? 'spin' : undefined} style={{ transformOrigin: '8px 8px' }}>
            <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v3h-3" {...stroke} />
          </g>
        </RailButton>
      </nav>

      {popover && (
        <div className={`rail__popover rail__popover--${popover}`}>
          {popover === 'contrast' ? (
            <label>
              <span className="rail__popover-head">
                Contraste <output>{contrast}</output>
              </span>
              <input
                autoFocus
                type="range"
                className="fine-slider"
                min={0}
                max={100}
                value={contrast}
                onChange={(e) => onContrastChange(Number(e.target.value))}
              />
            </label>
          ) : (
            <label>
              <span className="rail__popover-head">
                Opacité <output>{Math.round(opacity * 100)} %</output>
              </span>
              <input
                autoFocus
                type="range"
                className="fine-slider"
                min={0.3}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => onOpacityChange(Number(e.target.value))}
              />
            </label>
          )}
        </div>
      )}
    </div>
  )
}
