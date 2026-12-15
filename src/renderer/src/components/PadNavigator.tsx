import { useCallback, useEffect, useRef, useState } from 'react'
import type { PadButton } from '../api'
import {
  adjust,
  closestTo,
  controlOf,
  entryOf,
  inView,
  isAdjustable,
  isTextField,
  pressEscape,
  scrollerOf,
  setFieldValue,
  step,
  targetsIn,
  topLayer,
  zones,
  type Direction
} from '../lib/padNav'

type Field = HTMLInputElement | HTMLTextAreaElement

const LETTERS = ['1234567890', 'azertyuiop', 'qsdfghjklm', "wxcvbn'-éè"]
const DIGITS = ['123', '456', '789', '0.']

/** On-screen keyboard: the controller types without the real one. */
function PadKeys({ field, onClose }: { field: Field; onClose: () => void }) {
  const [value, setValue] = useState(field.value)
  const numeric = field.type === 'number' || /numeric|decimal/.test(field.inputMode)
  const write = (next: string): void => {
    setFieldValue(field, next)
    setValue(field.value)
  }
  const enter = (): void => {
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    field.form?.requestSubmit()
    onClose()
  }
  return (
    <div className={`pad-keys${numeric ? ' pad-keys--digits' : ''}`} role="group" aria-label="Clavier à l’écran">
      <output className="pad-keys__value">{value || field.placeholder || ' '}</output>
      {(numeric ? DIGITS : LETTERS).map((row) => (
        <div key={row} className="pad-keys__row">
          {[...row].map((c) => (
            <button key={c} onClick={() => write(field.value + c)}>
              {c}
            </button>
          ))}
        </div>
      ))}
      <div className="pad-keys__row">
        {!numeric && (
          <button className="is-wide" onClick={() => write(`${field.value} `)}>
            espace
          </button>
        )}
        <button className="is-wide" onClick={() => write(field.value.slice(0, -1))}>
          ⌫
        </button>
        <button className="is-wide" onClick={() => write('')}>
          vider
        </button>
        <button className="is-wide" onClick={enter}>
          valider
        </button>
      </div>
    </div>
  )
}

export interface PadMapActions {
  /** D-pad on the map: the route's groups, or moving when there is none. */
  direction: (dir: Direction, repeat: boolean) => void
  collect: () => void
  uncollect: () => void
  /** Opens the aimed point's sheet; false when nothing is aimed. */
  details: () => boolean
  zoom: (by: 1 | -1) => void
  pan: (x: number, y: number) => void
  showcase: () => void
}

/**
 * PlayStation controller once PS has been pressed (src-tauri/src/gamepad.rs
 * sends the buttons). On the map it aims, collects and drives the route; L1
 * goes to the menus, where the d-pad reaches everything on screen, ✕ presses,
 * ○ goes back.
 */
export function PadNavigator({
  active,
  routeActive,
  onMenuChange,
  map
}: {
  active: boolean
  routeActive: boolean
  onMenuChange: (menu: boolean) => void
  map: PadMapActions
}) {
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState(false)
  const [field, setField] = useState<Field | null>(null)
  const ring = useRef<HTMLDivElement>(null)
  const held = useRef<HTMLElement | null>(null)
  const spot = useRef({ x: 0, y: 0 })
  /** What was held under each layer, to come back to it when it closes. */
  const under = useRef<{ layer: HTMLElement | null; el: HTMLElement | null }[]>([])
  const layer = useRef<HTMLElement | null>(null)
  /** Waiting for a panel or sheet that is opening. */
  const awaiting = useRef<{ selector: string; until: number } | null>(null)
  const ref = useRef({ menu, editing, field, map })
  ref.current = { menu, editing, field, map }

  const hold = useCallback((el: HTMLElement | null) => {
    held.current = el
    if (!el) return
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    // Leave a margin so the next ones show too.
    const s = scrollerOf(el)
    if (s) {
      const r = el.getBoundingClientRect()
      const box = s.getBoundingClientRect()
      if (r.bottom > box.bottom - 48) s.scrollTop += r.bottom - box.bottom + 48
      else if (r.top < box.top + 48) s.scrollTop -= box.top + 48 - r.top
    }
    // Hover-only details (titles, tooltips) for the one held.
    el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
  }, [])

  const toMap = useCallback(() => {
    setMenu(false)
    setEditing(false)
    setField(null)
    held.current = null
    awaiting.current = null
  }, [])

  useEffect(() => {
    if (!active) toMap()
  }, [active, toMap])
  useEffect(() => {
    onMenuChange(active && menu)
  }, [active, menu, onMenuChange])

  // Every frame in the menus: follow the held element, a layer that opens or
  // closes, and panels that re-render under the cursor.
  useEffect(() => {
    if (!active || !menu) return
    layer.current = topLayer()
    under.current = []
    let frame = 0
    const tick = (): void => {
      frame = requestAnimationFrame(tick)
      const wait = awaiting.current
      if (wait) {
        const root = document.querySelector<HTMLElement>(wait.selector)
        const el = root && entryOf(root)
        if (el) {
          awaiting.current = null
          layer.current = topLayer()
          hold(el)
        } else if (performance.now() > wait.until) awaiting.current = null
      }
      const top = topLayer()
      if (top !== layer.current) {
        const back = under.current.findIndex((u) => u.layer === top)
        if (back >= 0) {
          const el = under.current[back].el
          under.current.length = back
          hold(el?.isConnected ? el : entryOf(top ?? document))
        } else {
          // A layer replaced by another keeps what was under the first one.
          if (!layer.current || layer.current.isConnected) under.current.push({ layer: layer.current, el: held.current })
          if (top) hold(entryOf(top) ?? top)
        }
        layer.current = top
        setEditing(false)
      }
      const el = held.current
      if (!el?.isConnected || !el.checkVisibility()) {
        if (!awaiting.current) {
          const next = closestTo(spot.current.x, spot.current.y, top ?? document) ?? top
          if (next) hold(next)
          setEditing(false)
        }
      }
      const r = held.current?.getBoundingClientRect()
      const box = ring.current
      if (!box) return
      if (!r || !held.current || (held.current !== top && !inView(held.current))) {
        box.style.opacity = '0'
        return
      }
      spot.current = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }
      box.style.opacity = '1'
      box.style.transform = `translate(${r.left - 4}px, ${r.top - 4}px)`
      box.style.width = `${r.width + 8}px`
      box.style.height = `${r.height + 8}px`
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [active, menu, hold])

  // A field that goes away takes its keyboard with it.
  useEffect(() => {
    if (!field) return
    const t = setInterval(() => !field.isConnected && setField(null), 300)
    return () => clearInterval(t)
  }, [field])

  useEffect(() => {
    if (!active) return
    const enter = (el: HTMLElement | null): void => {
      hold(el)
      setMenu(true)
    }

    const goBack = (): void => {
      if (ref.current.editing) return setEditing(false)
      if (ref.current.field) return setField(null)
      const top = topLayer()
      if (top) {
        const close = top.querySelector<HTMLElement>('[aria-label^="Fermer"]')
        if (top.matches('.pp-lightbox')) top.click()
        else if (close) close.click()
        else pressEscape()
        return
      }
      const el = held.current
      const panel = el?.closest('.showcase')
      if (panel) {
        // A character's page goes back to the list first.
        const inner = panel.querySelector<HTMLElement>('[data-pad-back]')
        const close = inner ?? panel.querySelector<HTMLElement>('.showcase__head [aria-label^="Fermer"]')
        if (close) {
          // Then land in the list, or on the button that opened the panel.
          const then = inner ? '.showcase' : '.side-triggers'
          if (document.querySelector(then)) awaiting.current = { selector: then, until: performance.now() + 800 }
          return close.click()
        }
      }
      el?.closest('.leaflet-popup')?.querySelector<HTMLElement>('.leaflet-popup-close-button')?.click()
      toMap()
    }

    const press = (): void => {
      const el = held.current
      if (!el) return
      const control = controlOf(el)
      if (isTextField(control)) return setField(control)
      if (isAdjustable(control)) return setEditing((v) => !v)
      el.click()
    }

    const page = (by: 1 | -1): void => {
      const el = held.current
      const s = el && scrollerOf(el)
      if (!s) return
      s.scrollTop += by * s.clientHeight * 0.8
      const box = s.getBoundingClientRect()
      hold(closestTo(spot.current.x, by > 0 ? box.top + 60 : box.bottom - 60, s))
    }

    const onMenu = (button: PadButton, repeat: boolean): void => {
      const el = held.current
      switch (button) {
        case 'up':
        case 'down':
        case 'left':
        case 'right': {
          const control = el && controlOf(el)
          if (ref.current.editing && control && isAdjustable(control)) {
            // In a list, down goes to the next line; on a slider, up is more.
            const more = control instanceof HTMLSelectElement ? button === 'down' || button === 'right' : button === 'up' || button === 'right'
            return adjust(control, more ? 1 : -1)
          }
          if (!el) return hold(entryOf(topLayer() ?? document))
          // Scrolled away with the stick: start again from what shows.
          if (!inView(el)) {
            const box = scrollerOf(el)?.getBoundingClientRect()
            return hold(closestTo(spot.current.x, box ? (box.top + box.bottom) / 2 : spot.current.y, scrollerOf(el) ?? document) ?? el)
          }
          const next = step(el, button)
          if (next) hold(next)
          return
        }
        case 'cross':
          return repeat ? undefined : press()
        case 'circle':
          return goBack()
        case 'triangle':
          awaiting.current = { selector: '.showcase', until: performance.now() + 1500 }
          return ref.current.map.showcase()
        case 'l1':
        case 'r1': {
          if (topLayer()) return
          const list = zones()
          const at = list.findIndex((z) => el && z.contains(el))
          const next = list[(at + (button === 'r1' ? 1 : -1) + list.length) % list.length]
          if (next) hold(entryOf(next))
          return setEditing(false)
        }
        case 'l2':
          return page(-1)
        case 'r2':
          return page(1)
      }
    }

    const onMap = (button: PadButton, repeat: boolean): void => {
      const m = ref.current.map
      // A dialog is open (update, news): it comes first.
      const top = topLayer()
      if (top) return enter(entryOf(top) ?? top)
      switch (button) {
        case 'up':
        case 'down':
        case 'left':
        case 'right':
          return m.direction(button, repeat)
        case 'cross':
          return m.collect()
        case 'square':
          return m.uncollect()
        case 'triangle':
          awaiting.current = { selector: '.showcase', until: performance.now() + 1500 }
          setMenu(true)
          return m.showcase()
        case 'circle':
          return window.api.leaveGamepadMode()
        case 'l1': {
          const first = zones()[0]
          return enter(first ? entryOf(first) : null)
        }
        case 'r1':
          if (!m.details()) return
          awaiting.current = { selector: '.leaflet-popup, .pp-docked', until: performance.now() + 1500 }
          return setMenu(true)
        case 'l2':
          return m.zoom(-1)
        case 'r2':
          return m.zoom(1)
      }
    }

    const offButton = window.api.onGamepadButton(({ button, repeat }) =>
      ref.current.menu ? onMenu(button, repeat) : onMap(button, repeat)
    )
    const offPan = window.api.onGamepadPan(({ x, y }) => {
      if (!ref.current.menu) return ref.current.map.pan(x, y)
      const el = held.current
      const top = topLayer()
      const s = (el && scrollerOf(el)) ?? (top && targetsIn(top).map(scrollerOf).find(Boolean))
      if (s) s.scrollBy(x * 26, y * 26)
    })
    return () => {
      offButton()
      offPan()
    }
  }, [active, hold, toMap])

  if (!active) return null
  return (
    <>
      {menu && <div className={`pad-focus${editing ? ' is-editing' : ''}`} ref={ring} aria-hidden="true" />}
      {field && <PadKeys key="keys" field={field} onClose={() => setField(null)} />}
      <div className={`pad-banner${menu ? ' pad-banner--menu' : ''}`} role="status">
        <span className="pad-banner__title">{menu ? 'Manette : menus' : 'Manette : carte'}</span>
        {editing ? (
          <>
            <span>◀ ▶ changer la valeur</span>
            <span>✕ ou ○ valider</span>
          </>
        ) : menu ? (
          <>
            <span>✚ se déplacer</span>
            <span>✕ choisir</span>
            <span>○ retour</span>
            <span>L1/R1 zone</span>
            <span>L2/R2 page</span>
            <span>stick droit défiler</span>
          </>
        ) : (
          <>
            {routeActive ? (
              <>
                <span>◀ ▶ route</span>
                <span>▼ groupe ramassé</span>
                <span>▲ recentrer</span>
              </>
            ) : (
              <span>✚ ou stick droit : bouger</span>
            )}
            <span>✕ cocher</span>
            <span>□ décocher</span>
            <span>R1 fiche</span>
            <span>L1 menus</span>
            <span>△ vitrine</span>
            <span>L2/R2 zoom</span>
            <span>○ quitter</span>
          </>
        )}
      </div>
    </>
  )
}
