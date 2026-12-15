import type L from 'leaflet'
import type { MapLabelNode, MapPoint } from '../../../shared/mapTypes'

/**
 * Controller map mode: a crosshair at the map's centre (where ✕ aims) and a
 * ring on the point ✕ would collect, with its name. Positions are the map
 * container's, so it follows the map wherever the window puts it.
 */
export function PadReticle({
  map,
  aim,
  label
}: {
  map: L.Map
  aim: { point: MapPoint; x: number; y: number } | null
  label: MapLabelNode | undefined
}) {
  const box = map.getContainer().getBoundingClientRect()
  const cx = box.left + box.width / 2
  const cy = box.top + box.height / 2
  return (
    <div className="pad-reticle" aria-hidden="true">
      <span className={`pad-reticle__cross${aim ? ' has-aim' : ''}`} style={{ left: cx, top: cy }} />
      {aim && (
        <>
          <svg className="pad-reticle__link" width="100%" height="100%">
            <line x1={cx} y1={cy} x2={box.left + aim.x} y2={box.top + aim.y} />
          </svg>
          <span className="pad-reticle__ring" style={{ left: box.left + aim.x, top: box.top + aim.y }}>
            <span className="pad-reticle__name">
              ✕ {label?.name ?? 'Point'}
            </span>
          </span>
        </>
      )}
    </div>
  )
}
