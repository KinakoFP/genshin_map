import { useEffect, useState } from 'react'
import { readAppearance } from '../lib/appearance'

/** The book's nations, as dots around the astrolabe. */
const DOTS = ['#8fd0b8', '#e0b04c', '#b99adb', '#a9c957', '#79bfe8', '#ec8a5a', '#b7bfe6', '#c9e3ee']
const DRAW_MS = 950
const FADE_MS = 380

/**
 * The astrolabe of the book's cover, drawn once at startup then faded out.
 * Never blocks a click; off with reduced motion or in « Apparence ».
 */
export function Splash() {
  const [stage, setStage] = useState<'draw' | 'fade' | 'gone'>(() =>
    readAppearance().splash && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'draw' : 'gone'
  )
  useEffect(() => {
    if (stage === 'gone') return
    const t = setTimeout(() => setStage(stage === 'draw' ? 'fade' : 'gone'), stage === 'draw' ? DRAW_MS + 250 : FADE_MS)
    return () => clearTimeout(t)
  }, [stage])
  if (stage === 'gone') return null
  const at = (i: number, r: number): [number, number] => [
    150 + Math.sin((i * Math.PI) / 4) * r,
    150 - Math.cos((i * Math.PI) / 4) * r
  ]
  return (
    <div className={`splash${stage === 'fade' ? ' is-fading' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 300 300" fill="none" stroke="currentColor" strokeWidth="1.4">
        <circle cx="150" cy="150" r="140" pathLength={1} />
        <circle cx="150" cy="150" r="104" pathLength={1} />
        <circle cx="150" cy="150" r="66" pathLength={1} />
        <ellipse cx="150" cy="150" rx="66" ry="25" transform="rotate(-24 150 150)" pathLength={1} />
        <ellipse cx="150" cy="150" rx="66" ry="25" transform="rotate(66 150 150)" pathLength={1} />
        <path d="M150 62l9 79 79 9-79 9-9 79-9-79-79-9 79-9z" pathLength={1} />
        <circle className="splash__core" cx="150" cy="150" r="8" fill="currentColor" stroke="none" />
        {DOTS.map((c, i) => {
          const [x, y] = at(i, 104)
          return <circle key={c} className="splash__dot" cx={x} cy={y} r="7" fill={c} stroke="none" style={{ animationDelay: `${420 + i * 60}ms` }} />
        })}
      </svg>
      <span>Astrolabe</span>
    </div>
  )
}
