/**
 * Controller navigation over the whole interface, without any panel having to
 * know about it: what can be reached is read from the page (buttons, fields,
 * links), and the d-pad goes to the nearest one in that direction.
 */

export type Direction = 'up' | 'down' | 'left' | 'right'

const TARGETS = 'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"]'
/** Layers that hold the controller until closed, topmost first. */
const LAYERS = ['.pad-keys', '.detach-ask', '.pp-lightbox', '.mini-dialog', '.pp-docked', '.char-picker__panel, .weapon-picker__panel, [role="dialog"]', '.rail__popover']
/** Parts of the screen L1/R1 go through, in order. */
const ZONES = ['.sidebar', '.weapon-panel', '.showcase', '.leaflet-popup', '.right-stack', '.route', '.rail', '.statusbar', '.mini-bar']

const onScreen = (r: DOMRect): boolean =>
  r.width > 3 && r.height > 3 && r.right > 4 && r.bottom > 4 && r.left < innerWidth - 4 && r.top < innerHeight - 4

const shown = (el: Element): boolean => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })

/** Nearest ancestor that scrolls, vertically or not. */
export function scrollerOf(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p)
    if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return p
    if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return p
  }
  return null
}

const overlaps = (a: DOMRect, b: DOMRect): boolean =>
  a.right > b.left + 2 && a.left < b.right - 2 && a.bottom > b.top + 2 && a.top < b.bottom - 2

/** On screen and not scrolled out of its list. */
export function inView(el: Element): boolean {
  const r = el.getBoundingClientRect()
  if (!onScreen(r)) return false
  for (let s = scrollerOf(el); s; s = scrollerOf(s)) if (!overlaps(r, s.getBoundingClientRect())) return false
  return true
}

/** In view and not behind another panel. */
export function open(el: Element): boolean {
  if (!inView(el)) return false
  const r = el.getBoundingClientRect()
  return [0.5, 0.15, 0.85].some((x) => {
    const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2)
    return !!top && (el.contains(top) || top.contains(el))
  })
}

/** The open dialog, picker or keyboard, else null (the whole page). */
export function topLayer(): HTMLElement | null {
  for (const sel of LAYERS) {
    const found = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => shown(e) && onScreen(e.getBoundingClientRect()))
    if (found.length) return found[found.length - 1]
  }
  return null
}

/** Everything the controller can land on under `root`. */
export function targetsIn(root: ParentNode): HTMLElement[] {
  const out = new Set<HTMLElement>()
  for (const el of root.querySelectorAll<HTMLElement>(TARGETS)) {
    if ((el as HTMLButtonElement).disabled || el.closest('[inert], .leaflet-marker-pane, .leaflet-control-container')) continue
    let target = el
    const r = el.getBoundingClientRect()
    // A field drawn by its label (checkbox, weapon list): the label is what shows.
    if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && (r.width < 4 || !shown(el))) {
      const label = el.closest('label')
      if (!label) continue
      target = label
    }
    const box = target.getBoundingClientRect()
    if (box.width < 4 || box.height < 4 || !shown(target)) continue
    out.add(target)
  }
  return [...out]
}

/** Reachable now: visible, or further down the list `from` is in. */
function reachable(list: HTMLElement[], scroller: HTMLElement | null): { near: HTMLElement[]; far: HTMLElement[] } {
  const near: HTMLElement[] = []
  const far: HTMLElement[] = []
  for (const el of list) {
    if (scroller?.contains(el)) {
      if (scrollerOf(el) === scroller || inView(el)) near.push(el)
    } else if (open(el)) far.push(el)
  }
  return { near, far }
}

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * Index of the best box in a direction: closest along it, then best aligned.
 * `aligned` keeps left/right on the same row.
 */
export function nearestIn(from: Box, boxes: Box[], dir: Direction, aligned: boolean): number {
  const vertical = dir === 'up' || dir === 'down'
  const sign = dir === 'down' || dir === 'right' ? 1 : -1
  const mid = (b: Box, v: boolean): number => (v ? (b.top + b.bottom) / 2 : (b.left + b.right) / 2)
  let best = -1
  let bestScore = Infinity
  boxes.forEach((b, i) => {
    if ((mid(b, vertical) - mid(from, vertical)) * sign < 3) return
    const gap = vertical
      ? sign > 0
        ? b.top - from.bottom
        : from.top - b.bottom
      : sign > 0
        ? b.left - from.right
        : from.left - b.right
    const size = vertical ? Math.min(from.bottom - from.top, b.bottom - b.top) : Math.min(from.right - from.left, b.right - b.left)
    // Side by side rather than beyond.
    if (gap < -size / 2) return
    const aside = vertical
      ? Math.max(0, b.left - from.right, from.left - b.right)
      : Math.max(0, b.top - from.bottom, from.top - b.bottom)
    if (aligned && !vertical && aside > 0) return
    const score = Math.max(0, gap) + aside * 2 + Math.abs(mid(b, !vertical) - mid(from, !vertical)) * 0.15
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  })
  return best
}

/** Where the d-pad goes from `current`. */
export function step(current: HTMLElement, dir: Direction): HTMLElement | null {
  const all = targetsIn(topLayer() ?? document).filter((e) => e !== current && !e.contains(current) && !current.contains(e))
  const from = current.getBoundingClientRect()
  // Outwards one list at a time: a nested list first, then the one around it.
  for (let scroller = scrollerOf(current); scroller; scroller = scrollerOf(scroller)) {
    const { near } = reachable(all, scroller)
    const i = nearestIn(from, near.map((e) => e.getBoundingClientRect()), dir, true)
    if (i >= 0) return near[i]
  }
  const { far } = reachable(all, null)
  const i = nearestIn(from, far.map((e) => e.getBoundingClientRect()), dir, false)
  return i >= 0 ? far[i] : null
}

/** First thing to land on in an area: what's active there, else the top-left one. */
export function entryOf(root: ParentNode): HTMLElement | null {
  const list = targetsIn(root).filter(open)
  // Not a title bar's buttons, nor one that closes.
  const closes = (e: HTMLElement): boolean =>
    /^fermer/i.test(e.getAttribute('aria-label') ?? '') || !!e.closest('.showcase__actions, [data-pad-back], .back-link')
  return (
    list.find((e) => e.matches('.is-active, .is-on, [aria-selected="true"]') && !closes(e)) ??
    list.find((e) => !closes(e)) ??
    list[0] ??
    null
  )
}

/** Nearest target to a spot, when the one held has disappeared. */
export function closestTo(x: number, y: number, root: ParentNode): HTMLElement | null {
  let best: HTMLElement | null = null
  let bestDist = Infinity
  for (const el of targetsIn(root).filter(open)) {
    const r = el.getBoundingClientRect()
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
    if (d < bestDist) {
      bestDist = d
      best = el
    }
  }
  return best
}

export function zones(): HTMLElement[] {
  return ZONES.flatMap((sel) => [...document.querySelectorAll<HTMLElement>(sel)]).filter(
    (z) => shown(z) && onScreen(z.getBoundingClientRect()) && targetsIn(z).some(open)
  )
}

/** The field behind a label that stands for it, else the element itself. */
export const controlOf = (el: HTMLElement): HTMLElement =>
  el instanceof HTMLLabelElement ? (el.querySelector<HTMLElement>('select, input, textarea') ?? el) : el

export const isTextField = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && !/^(checkbox|radio|range|button|submit|reset|color|file)$/.test(el.type))

/** Fields changed with the d-pad once ✕ has been pressed on them. */
export const isAdjustable = (el: Element): el is HTMLSelectElement | HTMLInputElement =>
  el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === 'range')

/** Sets a field the way typing would, so React sees the change. */
export function setFieldValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const proto =
    el instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

export function adjust(el: HTMLSelectElement | HTMLInputElement, by: 1 | -1): void {
  if (el instanceof HTMLSelectElement) {
    const options = [...el.options]
    let i = el.selectedIndex + by
    while (options[i]?.disabled) i += by
    if (options[i]) setFieldValue(el, options[i].value)
    return
  }
  const min = Number(el.min || 0)
  const max = Number(el.max || 100)
  // About twenty presses end to end, on the slider's own steps.
  const unit = Number(el.step) || 1
  const stride = Math.max(unit, Math.round((max - min) / 20 / unit) * unit)
  const next = Math.min(max, Math.max(min, Number(el.value) + by * stride))
  setFieldValue(el, String(Number(next.toFixed(6))))
}

export const pressEscape = (): void =>
  void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
