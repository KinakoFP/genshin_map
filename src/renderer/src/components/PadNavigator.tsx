import { useCallback, useEffect, useRef, useState } from 'react'
import { PadMotion, type PadMover } from '../lib/padMotion'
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

/** What □ takes off: the character or weapon the cursor is on. */
const removeButton = (el: HTMLElement | null): HTMLElement | null =>
  el?.closest('.team__member, .weapon-card')?.querySelector<HTMLElement>('.team__remove, .weapon-card__remove') ?? null

export interface PadMapActions {
  /** D-pad while a route is on: its groups. */
  direction: (dir: Direction) => void
  collect: () => void
  uncollect: () => void
  /** Opens the aimed point's sheet; false when nothing is aimed. */
  details: () => boolean
  zoom: (by: 1 | -1) => void
  /** Moves the map, frame by frame. */
  mover: PadMover
  /** Opens « Ma vitrine », or closes it; true when it opens in this window. */
  showcase: () => boolean
  /** Closes the panels laid over the map. */
  closePanels: () => void
}

/** In pixels of a d-pad direction. */
const AXES: Record<Direction, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
/** Rows whose secondary buttons only show under the mouse: shown when held too. */
const HOVER_ROWS = '.cat-row, .farm-row, .team__member'
/** Looking for open layers and covered targets costs more than following one: not on every frame. */
const SCAN_EVERY = 100

/**
 * PlayStation controller once PS has been pressed (src-tauri/src/gamepad.rs
 * sends the buttons). On the map it aims, collects and drives the route; L1
 * goes to the menus, where the d-pad reaches everything on screen, ✕ presses,
 * ○ goes back. In a detached panel's window there is no map: menus only.
 */
export function PadNavigator({
  active,
  routeActive = false,
  windows = 1,
  onMenuChange,
  map
}: {
  active: boolean
  routeActive?: boolean
  /** Windows on screen: L1/R1 go on to the next one past the last area. */
  windows?: number
  onMenuChange: (menu: boolean) => void
  map?: PadMapActions
}) {
  const [onMenus, setMenu] = useState(false)
  const menu = onMenus || !map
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
  const ref = useRef({ menu, editing, field, map, routeActive, windows })
  ref.current = { menu, editing, field, map, routeActive, windows }
  const heldRow = useRef<Element | null>(null)
  /** Something can be taken off with □ where the cursor is. */
  const [removable, setRemovable] = useState(false)

  const hold = useCallback((el: HTMLElement | null) => {
    held.current = el
    const row = el?.closest(HOVER_ROWS) ?? null
    if (row !== heldRow.current) {
      heldRow.current?.removeAttribute('data-pad-held')
      row?.setAttribute('data-pad-held', '')
      heldRow.current = row
    }
    setRemovable(!!removeButton(el))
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
    hold(null)
    awaiting.current = null
  }, [hold])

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
    let scanned = 0
    let visible = false
    let drawn = ''
    const tick = (): void => {
      frame = requestAnimationFrame(tick)
      const now = performance.now()
      const scan = now - scanned >= SCAN_EVERY || !held.current?.isConnected || !!awaiting.current
      if (scan) {
        scanned = now
        look()
      }
      const r = held.current?.getBoundingClientRect()
      const box = ring.current
      if (!box) return
      if (scan || held.current !== shownFor) {
        shownFor = held.current
        visible = !!held.current && (held.current === layer.current || inView(held.current))
      }
      const at = r && visible ? `${r.left},${r.top},${r.width},${r.height}` : ''
      if (at === drawn) return
      drawn = at
      if (!r || !visible) {
        box.style.opacity = '0'
        return
      }
      spot.current = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }
      box.style.opacity = '1'
      box.style.transform = `translate(${r.left - 4}px, ${r.top - 4}px)`
      box.style.width = `${r.width + 8}px`
      box.style.height = `${r.height + 8}px`
    }
    let shownFor: HTMLElement | null = null
    const look = (): void => {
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
    // The stick moves the map, or the list the cursor is in.
    let scroller: HTMLElement | null = null
    let onMapNow = false
    const motion = new PadMotion({
      start: () => {
        onMapNow = !ref.current.menu
        if (onMapNow) return ref.current.map?.mover.start?.()
        const el = held.current
        const top = topLayer()
        scroller = (el && scrollerOf(el)) ?? (top && targetsIn(top).map(scrollerOf).find(Boolean)) ?? null
      },
      move: (dx, dy) => {
        if (onMapNow === ref.current.menu) return false
        if (onMapNow) return ref.current.map?.mover.move(dx, dy)
        scroller?.scrollBy(dx, dy)
      },
      end: () => void (onMapNow && ref.current.map?.mover.end?.())
    })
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
        if (inner) {
          awaiting.current = { selector: '.showcase', until: performance.now() + 800 }
          return inner.click()
        }
      }
      const actions = ref.current.map
      // A detached window: the map takes over, or the game without it.
      if (!actions) return window.api.focusPadWindow('main')
      el?.closest('.leaflet-popup')?.querySelector<HTMLElement>('.leaflet-popup-close-button')?.click()
      // Nothing must be left over the map, wherever the cursor was.
      actions.closePanels()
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
        case 'square': {
          const remove = removeButton(el)
          if (!remove) return
          // On to the next one left, to take several off in a row.
          const rest = el?.closest('.team__strip') ? '.team__strip' : '.weapon-panel'
          remove.click()
          awaiting.current = { selector: rest, until: performance.now() + 300 }
          return
        }
        case 'triangle':
          return showcase()
        case 'l1':
        case 'r1': {
          // The book of the Archon quests: the shoulder buttons turn its pages.
          const turn = document.querySelector<HTMLElement>(`[data-pad-page="${button === 'r1' ? 'next' : 'prev'}"]`)
          if (turn) return turn.click()
          if (topLayer()) return
          const list = zones()
          const at = list.findIndex((z) => el && z.contains(el))
          const past = button === 'r1' ? at === list.length - 1 : at <= 0
          if (past && ref.current.windows > 1) return window.api.nextPadWindow(button === 'r1' ? 1 : -1)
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

    // Opens it with the cursor inside, or closes it and goes back to the map.
    const showcase = (): void => {
      const opens = ref.current.map?.showcase()
      if (opens === undefined) return
      if (!opens) return toMap()
      awaiting.current = { selector: '.showcase', until: performance.now() + 1500 }
      setMenu(true)
    }

    const onMap = (button: PadButton, repeat: boolean): void => {
      const m = ref.current.map
      if (!m) return
      // A dialog is open (update, news): it comes first.
      const top = topLayer()
      if (top) return enter(entryOf(top) ?? top)
      switch (button) {
        case 'up':
        case 'down':
        case 'left':
        case 'right':
          if (ref.current.routeActive) return repeat ? undefined : m.direction(button)
          return motion.setDpad(...AXES[button])
        case 'release':
          return motion.setDpad(0, 0)
        case 'cross':
          return m.collect()
        case 'square':
          return m.uncollect()
        case 'triangle':
          return showcase()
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
    const offPan = window.api.onGamepadPan(({ x, y }) => motion.setStick(x, y))
    return () => {
      motion.stop()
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
            {removable && <span>□ retirer</span>}
            <span>○ {map ? 'retour' : 'retour à la carte'}</span>
            <span>L1/R1 zone{windows > 1 ? ' et fenêtre' : ''}</span>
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
