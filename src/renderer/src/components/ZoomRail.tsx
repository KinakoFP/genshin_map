import type L from 'leaflet'

export function ZoomRail({ map }: { map: L.Map | null }) {
  if (!map) return null

  return (
    <div className="zoom-rail">
      <button className="zoom-rail__btn" onClick={() => map.zoomIn()} title="Zoomer">
        <svg viewBox="0 0 16 16" width="15" height="15">
          <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <button className="zoom-rail__btn" onClick={() => map.zoomOut()} title="Dézoomer">
        <svg viewBox="0 0 16 16" width="15" height="15">
          <path d="M2 8h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}
