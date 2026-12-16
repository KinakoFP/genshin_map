/**
 * Smooth movement from the controller: the stick (about 30 reports a second)
 * and a held d-pad direction only set a speed, applied once per screen frame
 * and eased, so it looks like a mouse drag whatever the report rate.
 */

/** Pixels per second, stick fully tilted or d-pad held. */
const STICK_SPEED = 1350
const DPAD_SPEED = 850
/** Same dead zone as src-tauri/src/gamepad.rs. */
const DEADZONE = 0.22
/** Time to get most of the way to a new speed, in ms. */
const EASE = 55
/** No report for this long (controller unplugged): stop. */
const STICK_TIMEOUT = 220
const DPAD_TIMEOUT = 700

export interface PadMover {
  start?: () => void
  /** Whole pixels to move by; false stops the movement. */
  move: (dx: number, dy: number) => boolean | void
  end?: () => void
}

export class PadMotion {
  private stick = { x: 0, y: 0, at: 0 }
  private dpad = { x: 0, y: 0, at: 0 }
  private vx = 0
  private vy = 0
  private rest = { x: 0, y: 0 }
  private frame = 0
  private last = 0

  constructor(private mover: PadMover) {}

  setStick(x: number, y: number): void {
    const size = Math.min(1, Math.hypot(x, y))
    // Gentle near the centre, fast at the edge.
    const speed = size > DEADZONE ? ((size - DEADZONE) / (1 - DEADZONE)) ** 1.6 * STICK_SPEED : 0
    this.stick = { x: speed ? (x / size) * speed : 0, y: speed ? (y / size) * speed : 0, at: performance.now() }
    if (speed) this.run()
  }

  setDpad(x: number, y: number): void {
    this.dpad = { x: x * DPAD_SPEED, y: y * DPAD_SPEED, at: performance.now() }
    if (x || y) this.run()
  }

  stop(): void {
    this.stick.x = this.stick.y = this.dpad.x = this.dpad.y = this.vx = this.vy = 0
    if (!this.frame) return
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.mover.end?.()
  }

  private run(): void {
    if (this.frame) return
    this.last = performance.now()
    this.rest = { x: 0, y: 0 }
    this.mover.start?.()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (): void => {
    const now = performance.now()
    const dt = Math.min(60, now - this.last)
    this.last = now
    const stick = now - this.stick.at < STICK_TIMEOUT
    const dpad = now - this.dpad.at < DPAD_TIMEOUT
    const tx = (stick ? this.stick.x : 0) + (dpad ? this.dpad.x : 0)
    const ty = (stick ? this.stick.y : 0) + (dpad ? this.dpad.y : 0)
    const k = 1 - Math.exp(-dt / EASE)
    this.vx += (tx - this.vx) * k
    this.vy += (ty - this.vy) * k
    if (!tx && !ty && Math.hypot(this.vx, this.vy) < 12) return this.stop()
    // Whole pixels only (half ones blur the map), the rest carried over.
    const x = this.rest.x + (this.vx * dt) / 1000
    const y = this.rest.y + (this.vy * dt) / 1000
    const dx = Math.trunc(x)
    const dy = Math.trunc(y)
    this.rest = { x: x - dx, y: y - dy }
    if ((dx || dy) && this.mover.move(dx, dy) === false) return this.stop()
    this.frame = requestAnimationFrame(this.tick)
  }
}
