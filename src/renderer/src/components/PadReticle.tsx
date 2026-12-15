import type L from 'leaflet'
import type { MapLabelNode, MapPoint } from '../../../shared/mapTypes'

/** A point in the controller's reach, and where it is in the map container. */
export interface PadAim {
  point: MapPoint
  x: number
  y: number
}

/**
 * Controller on the map: a crosshair at the centre, a ring on the point ✕
 * would collect and one on the collected point □ would uncheck, with their
 * names. Positions are the map container's, so it follows the map wherever
 * the window puts it.
 */
export function PadReticle({
  map,
  aim,
  done,
  label,
  doneLabel
}: {
  map: L.Map
  aim: PadAim | null
  done: PadAim | null
  label: MapLabelNode | undefined
  doneLabel: MapLabelNode | undefined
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
            <span className="pad-reticle__name">✕ {label?.name ?? 'Point'}</span>
          </span>
        </>
      )}
      {done && (
        <span
          className="pad-reticle__ring pad-reticle__ring--done"
          style={{ left: box.left + done.x, top: box.top + done.y }}
        >
          <span className="pad-reticle__name">□ décocher {doneLabel?.name ?? 'ce point'}</span>
        </span>
      )}
    </div>
  )
}
