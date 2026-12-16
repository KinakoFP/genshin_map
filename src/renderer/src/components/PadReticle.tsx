import { useEffect, useRef, useState } from 'react'
import type L from 'leaflet'
import type { MapLabelNode } from '../../../shared/mapTypes'
import { padAim, type PadAim, type PadIndex } from '../lib/padAim'

/** While the map moves, the target is looked for again at most this often (ms). */
const AIM_EVERY = 80

/**
 * Controller on the map: a crosshair at the centre, a ring on the point ✕
 * would collect and one on the collected point □ would uncheck, with their
 * names. Follows the map by itself, straight in the page: nothing else
 * re-renders while it moves.
 */
export function PadReticle({
  map,
  index,
  collected,
  labelsById
}: {
  map: L.Map
  index: PadIndex
  collected: Set<number>
  labelsById: Map<number, MapLabelNode>
}) {
  const [aim, setAim] = useState<{ next: PadAim | null; done: PadAim | null }>({ next: null, done: null })
  const aimRef = useRef(aim)
  aimRef.current = aim
  const next = useRef<HTMLSpanElement>(null)
  const done = useRef<HTMLSpanElement>(null)
  const line = useRef<SVGLineElement>(null)
  const root = useRef<HTMLDivElement>(null)

  const place = (): void => {
    const put = (el: HTMLElement | null, a: PadAim | null): L.Point | null => {
      if (!el || !a) return null
      const at = map.latLngToContainerPoint([a.lat, a.lng])
      el.style.transform = `translate(${at.x}px, ${at.y}px)`
      return at
    }
    const at = put(next.current, aimRef.current.next)
    put(done.current, aimRef.current.done)
    if (at && line.current) {
      const size = map.getSize()
      line.current.setAttribute('x1', String(size.x / 2))
      line.current.setAttribute('y1', String(size.y / 2))
      line.current.setAttribute('x2', String(at.x))
      line.current.setAttribute('y2', String(at.y))
    }
  }
  const placeRef = useRef(place)
  placeRef.current = place

  useEffect(() => {
    let last = 0
    const look = (): void => {
      last = performance.now()
      const found = padAim(map, index, collected)
      const cur = aimRef.current
      if (found.next?.point !== cur.next?.point || found.done?.point !== cur.done?.point) setAim(found)
    }
    const onMove = (): void => {
      placeRef.current()
      if (performance.now() - last >= AIM_EVERY) look()
    }
    const onEnd = (): void => {
      look()
      placeRef.current()
    }
    // The map scales on its own during a zoom: rings come back once it's done.
    const hide = (): void => void root.current?.classList.add('is-zooming')
    const show = (): void => {
      root.current?.classList.remove('is-zooming')
      onEnd()
    }
    look()
    map.on('move', onMove).on('moveend resize', onEnd).on('zoomstart', hide).on('zoomend', show)
    return () => {
      map.off('move', onMove).off('moveend resize', onEnd).off('zoomstart', hide).off('zoomend', show)
    }
  }, [map, index, collected])
  useEffect(() => placeRef.current())

  const name = (a: PadAim): string | undefined => labelsById.get(a.point.label_id)?.name
  return (
    <div className="pad-reticle" aria-hidden="true" ref={root}>
      <span className={`pad-reticle__cross${aim.next ? ' has-aim' : ''}`} />
      {aim.next && (
        <>
          <svg className="pad-reticle__link" width="100%" height="100%">
            <line ref={line} />
          </svg>
          <span className="pad-reticle__at" ref={next}>
            <span className="pad-reticle__ring" />
            <span className="pad-reticle__name">✕ {name(aim.next) ?? 'Point'}</span>
          </span>
        </>
      )}
      {aim.done && (
        <span className="pad-reticle__at" ref={done}>
          <span className="pad-reticle__ring pad-reticle__ring--done" />
          <span className="pad-reticle__name">□ décocher {name(aim.done) ?? 'ce point'}</span>
        </span>
      )}
    </div>
  )
}
