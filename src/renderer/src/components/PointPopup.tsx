import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Popup } from 'react-leaflet'
import type L from 'leaflet'
import type { MapLabelNode, MapPoint, PointInfo } from '../../../shared/mapTypes'
import { gameToPixel, pixelToLatLng } from '../lib/coordTransform'
import { LANG } from '../hooks/useMapData'

/** Shared across popups so reopening a point (or flipping between two) is instant. */
const infoCache = new Map<string, Promise<PointInfo>>()

function loadPointInfo(mapId: number, pointId: number): Promise<PointInfo> {
  const key = `${mapId}:${pointId}`
  let hit = infoCache.get(key)
  if (!hit) {
    hit = window.api.getPointInfo(pointId, LANG, mapId)
    hit.catch(() => infoCache.delete(key))
    infoCache.set(key, hit)
  }
  return hit
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; info: PointInfo }

/**
 * Opened by clicking a marker: the community screenshot HoYoLAB players
 * attached to that point (where the chest actually sits, which wall to climb)
 * plus their written hint, and the collected toggle. Right-clicking a marker
 * still toggles it directly, for fast farming without the popup.
 */
export function PointPopup({
  mapId,
  point,
  label,
  origin,
  collected,
  onToggleCollected,
  onClose,
  docked = false
}: {
  mapId: number
  point: MapPoint
  label: MapLabelNode | undefined
  origin: [number, number]
  collected: boolean
  onToggleCollected: (pointId: number) => void
  onClose: () => void
  /** Mini-map: too small for a popup beside the marker, so the sheet fills the window. */
  docked?: boolean
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [imageIndex, setImageIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const popupRef = useRef<L.Popup>(null)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    setImageIndex(0)
    setZoomed(false)
    loadPointInfo(mapId, point.id).then(
      (info) => !cancelled && setState({ status: 'ready', info }),
      () => !cancelled && setState({ status: 'error' })
    )
    return () => {
      cancelled = true
    }
  }, [mapId, point.id])

  // The popup measures itself once; re-measure whenever its content changes
  // size (text arriving, a photo finishing loading) so it stays anchored.
  const relayout = (): void => {
    popupRef.current?.update()
  }
  useEffect(relayout, [state, imageIndex])

  useEffect(() => {
    if (!zoomed) return
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setZoomed(false)
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [zoomed])

  const [px, py] = gameToPixel(point.x_pos, point.y_pos, origin)
  const info = state.status === 'ready' ? state.info : null
  const images = info?.images ?? []
  const image = images[imageIndex]

  const body = (
    <>
      <div className="pp">
        <header className="pp__head">
          {label?.icon && <img className="pp__icon" src={label.icon} alt="" />}
          <span className="pp__title">
            <span className="eyebrow">Point #{point.id}</span>
            <span className="pp__name">{label?.name ?? 'Point'}</span>
          </span>
        </header>

        {state.status === 'loading' && (
          <div className="pp__photo pp__photo--placeholder">
            <span className="spinner" />
          </div>
        )}
        {state.status === 'error' && <p className="pp__empty">Détails indisponibles (HoYoLAB injoignable).</p>}
        {info && image && (
          <figure className="pp__photo">
            <button className="pp__photo-btn" onClick={() => setZoomed(true)} title="Agrandir la photo">
              <img src={image} alt={`Photo du point ${label?.name ?? ''}`} onLoad={relayout} draggable={false} />
            </button>
            {images.length > 1 && (
              <figcaption className="pp__pager">
                {images.map((_, i) => (
                  <button
                    key={i}
                    className={i === imageIndex ? 'is-active' : undefined}
                    onClick={() => setImageIndex(i)}
                    aria-label={`Photo ${i + 1}`}
                  />
                ))}
              </figcaption>
            )}
          </figure>
        )}
        {info && !image && !info.content && <p className="pp__empty">Pas de photo ni d’indication pour ce point.</p>}
        {info?.content && <p className="pp__content">{info.content}</p>}
        {info && (info.author || info.contributors.length > 0) && (
          <p className="pp__credit">
            Contribution HoYoLAB
            {info.contributors.length > 0
              ? ` · ${info.contributors.slice(0, 2).join(', ')}`
              : info.author && info.author !== 'Account Deleted'
                ? ` · ${info.author}`
                : ''}
          </p>
        )}

        <button
          className={`pp__collect${collected ? ' is-collected' : ''}`}
          onClick={() => onToggleCollected(point.id)}
        >
          <span className="check__box" aria-hidden="true" />
          {collected ? 'Ramassé' : 'Marquer comme ramassé'}
        </button>
        <p className="pp__hint">Clic droit sur un marqueur : ramassé sans ouvrir la fiche.</p>
      </div>

      {/* Portaled: Leaflet's panes are CSS-transformed, which would trap a
          position:fixed overlay inside the map pane. */}
      {zoomed &&
        image &&
        createPortal(
          <div className="pp-lightbox" onClick={() => setZoomed(false)} role="dialog" aria-label="Photo agrandie">
            <img src={image} alt="" />
          </div>,
          document.body
        )}
    </>
  )

  if (docked)
    return createPortal(
      <div className="pp-docked" role="dialog" aria-label={label?.name ?? 'Point'}>
        <button className="pp-docked__close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
        {body}
      </div>,
      document.body
    )

  return (
    <Popup
      ref={popupRef}
      position={pixelToLatLng(px, py)}
      className="point-popup"
      maxWidth={340}
      minWidth={260}
      // Keep clear of the floating chrome: sidebar on the left, status bar and
      // floor tabs on top, tool rail on the right.
      autoPanPaddingTopLeft={[380, 120]}
      autoPanPaddingBottomRight={[90, 40]}
      eventHandlers={{ remove: onClose }}
    >
      {body}
    </Popup>
  )
}
