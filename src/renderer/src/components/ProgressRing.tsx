const R = 14
const C = 2 * Math.PI * R

/** Circular completion gauge used for top-level categories. */
export function ProgressRing({ done, total, icon }: { done: number; total: number; icon?: string }) {
  const pct = total > 0 ? done / total : 0
  const complete = total > 0 && done === total
  return (
    <span className="ring" title={total > 0 ? `${Math.round(pct * 100)} %` : undefined}>
      <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
        <circle cx="18" cy="18" r={R} className="ring__track" />
        <circle
          cx="18"
          cy="18"
          r={R}
          className={`ring__fill${complete ? ' is-complete' : ''}`}
          strokeDasharray={`${(C * pct).toFixed(1)} ${C.toFixed(1)}`}
          transform="rotate(-90 18 18)"
        />
      </svg>
      {icon ? <img src={icon} alt="" /> : <span className="ring__pct">{Math.round(pct * 100)}</span>}
    </span>
  )
}
