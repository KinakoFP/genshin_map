import { useState } from 'react'
import { materialIconUrl } from '../lib/characterCost'

/** The game's Mora coin (item 202); a plain drawn coin when offline. */
export function MoraIcon() {
  const [failed, setFailed] = useState(false)
  if (failed)
    return (
      <svg className="mora-icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="8" cy="8" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.1" />
      </svg>
    )
  return (
    <img
      className="mora-icon"
      src={materialIconUrl(202)}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}
