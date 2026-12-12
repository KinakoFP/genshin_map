/**
 * Weapon types as genshin-db writes them (WeaponEntry.type and
 * CharacterEntry.weaponType), in the game's own order, with a short label
 * for the picker's filter tabs.
 */
export const WEAPON_TYPES = [
  { type: 'Épée à une main', short: 'Épée' },
  { type: 'Épée à deux mains', short: 'Claymore' },
  { type: "Arme d'hast", short: 'Hast' },
  { type: 'Arc', short: 'Arc' },
  { type: 'Catalyseur', short: 'Catalyseur' }
] as const

export function weaponTypeShort(type: string | null | undefined): string {
  return WEAPON_TYPES.find((t) => t.type === type)?.short ?? type ?? ''
}
