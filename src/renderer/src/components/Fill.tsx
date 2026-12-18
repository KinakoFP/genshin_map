import { useEffect, useRef, useState } from 'react'

const GLOW_MS = 900

/**
 * The filled part of a progress bar. It glows at its tip for a moment when it
 * moves forward, and ends in a small gold diamond once full (book.css-free:
 * styles under « Barres de progression » in index.css).
 */
export function Fill({ pct, complete }: { pct: number; complete?: boolean }) {
  const prev = useRef(pct)
  const [rising, setRising] = useState(false)
  useEffect(() => {
    const up = pct > prev.current + 0.01
    prev.current = pct
    if (!up) return
    setRising(true)
    const t = setTimeout(() => setRising(false), GLOW_MS)
    return () => clearTimeout(t)
  }, [pct])
  const full = complete ?? pct >= 99.999
  return (
    <span
      className={`fill${rising ? ' is-rising' : ''}${full ? ' is-complete' : ''}`}
      style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
    />
  )
}
