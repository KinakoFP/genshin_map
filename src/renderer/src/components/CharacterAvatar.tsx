import { useEffect, useState } from 'react'
import type { CharacterEntry } from '../data/charactersData'

/**
 * Some very recently-released characters (or ones HoYoLAB's calculator tool
 * hasn't caught up on yet) have no working icon URL at all. Rather than a
 * broken-image glyph, fall back to an initial on the element color — same
 * spot, same size, just never visibly broken.
 */
export function CharacterAvatar({ character }: { character: CharacterEntry }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => setFailed(false), [character.icon])

  if (failed) {
    return <span className="char-avatar-fallback">{character.name.charAt(0)}</span>
  }
  return <img src={character.icon} alt="" draggable={false} onError={() => setFailed(true)} />
}
