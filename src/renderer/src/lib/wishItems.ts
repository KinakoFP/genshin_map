import type { NameIndex } from './builds'
import { nameKey } from './talentPriority'

export interface WishItem {
  name: string
  icon: string | null
  /** Characters only, as the game's data writes it ("Wind"). */
  element: string | null
}

/** A wished character or weapon from its English name, in French with its icon once names are loaded. */
export function wishItem(name: string, idx: NameIndex | null): WishItem {
  const key = nameKey(name)
  const avatar = idx?.avatarByEn.get(key)
  if (idx && avatar) return idx.names.avatars[avatar]
  const weapon = idx?.weaponByEn.get(key)
  if (idx && weapon) return { ...idx.names.weapons[weapon], element: null }
  return { name, icon: null, element: null }
}
