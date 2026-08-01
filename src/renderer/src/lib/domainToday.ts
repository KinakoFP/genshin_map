import { CHARACTER_COSTS } from './characterMatch'
import { TALENT_BOOK_DAY_GROUP, type DomainDayGroup } from '../data/talentDomains'
import type { CharacterEntry } from '../data/charactersData'

const TEACHING_PREFIXES = ["Enseignement de l'", 'Enseignement de la ', 'Enseignement du ', 'Enseignement des ']

/**
 * A character's talent-book family (e.g. "Poésie", "Résistance"), read off
 * the first tier of their generated talent cost table — same source
 * (characterCosts.json) characterMatch.ts already reads for boss materials.
 * Null for characters with no normal talent-book cost at all (Travelers,
 * anyone missing from the generated table).
 */
function getTalentBookFamily(characterName: string): string | null {
  const firstTier = CHARACTER_COSTS[characterName]?.talent?.[0]
  if (!firstTier) return null
  for (const prefix of TEACHING_PREFIXES) {
    const material = firstTier.find((m) => m.name.startsWith(prefix))
    if (material) return material.name.slice(prefix.length)
  }
  return null
}

const DAY_LABELS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

export function getTodayLabel(date: Date = new Date()): string {
  return DAY_LABELS[date.getDay()]
}

function getDayGroup(date: Date): DomainDayGroup | 'sunday' {
  switch (date.getDay()) {
    case 0:
      return 'sunday'
    case 1:
    case 4:
      return 'mon_thu'
    case 2:
    case 5:
      return 'tue_fri'
    default:
      return 'wed_sat'
  }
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
  const group = getDayGroup(date)
  return characters
    .filter((character) => {
      const family = getTalentBookFamily(character.name)
      const familyGroup = family ? TALENT_BOOK_DAY_GROUP[family] : undefined
      if (!familyGroup) return false
      return group === 'sunday' || familyGroup === group
    })
    .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name))
}
