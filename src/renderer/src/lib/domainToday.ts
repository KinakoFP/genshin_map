import { CHARACTER_COSTS, TALENT_BOOK_DAYS, WEAPON_COSTS, WEAPON_MATERIAL_DAYS } from '../data/characterStore'
import type { CharacterEntry } from '../data/charactersData'

/**
 * A character's lowest-tier talent book ("Enseignement de la Poésie"), read
 * off the first step of their talent cost table. Its farming days come from
 * genshin-db's domain data (TALENT_BOOK_DAYS), so new nations need no code.
 * Null for characters with no talent-book cost (Travelers).
 */
export function getTalentBook(characterName: string): string | null {
  const firstTier = CHARACTER_COSTS[characterName]?.talent?.[0]
  return firstTier?.find((m) => m.name.startsWith('Enseignement '))?.name ?? null
}

export const DAY_LABELS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

export function getTodayLabel(date: Date = new Date()): string {
  return DAY_LABELS[date.getDay()]
}

/**
 * Every character whose talent-book domain is actually open today — every
 * domain is open on Sundays regardless of family, so that day returns
 * everyone with a known family rather than an empty/near-empty list.
 */
export function getCharactersFarmableToday(
  characters: CharacterEntry[],
  date: Date = new Date()
): CharacterEntry[] {
  const today = date.getDay()
  return characters
    .filter((character) => {
      const book = getTalentBook(character.name)
      return book ? (TALENT_BOOK_DAYS[book]?.includes(today) ?? false) : false
    })
    .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name))
}

/**
 * Weekday names a character's talent books can be farmed on, Monday first
 * ("mardi, vendredi, dimanche"). Empty when the book or its days are unknown.
 */
export function getTalentBookDayLabels(characterName: string): string[] {
  const book = getTalentBook(characterName)
  const days = book ? (TALENT_BOOK_DAYS[book] ?? []) : []
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_LABELS[d])
}

/**
 * Days a weapon's domain material can be farmed, read off its first
 * ascension step (the lowest tier, the one genshin-db gives days for).
 */
export function getWeaponMaterialDays(weaponName: string): { labels: string[]; today: boolean } {
  const material = WEAPON_COSTS[weaponName]?.[0]?.find((m) => WEAPON_MATERIAL_DAYS[m.name])
  const days = material ? WEAPON_MATERIAL_DAYS[material.name] : []
  return {
    labels: [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_LABELS[d]),
    today: days.includes(new Date().getDay())
  }
}
