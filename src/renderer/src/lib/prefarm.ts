import type { CostEntry } from '../../../shared/characterTypes'
import { CHARACTERS, CHARACTER_COSTS, WEAPON_COSTS } from '../data/characterStore'
import type { UpcomingCharacter } from '../data/upcoming'
import { categorizeCost } from './characterCost'

export interface PrefarmMaterial {
  entry: CostEntry
  /** Already used by a released character or weapon: it can be farmed now. */
  available: boolean
}

/** Every material id used by released characters and weapons. */
function knownMaterials(): Map<number, CostEntry> {
  const byId = new Map<number, CostEntry>()
  const add = (phases: CostEntry[][] | null | undefined): void => {
    for (const phase of phases ?? []) for (const m of phase) if (!byId.has(m.id)) byId.set(m.id, m)
  }
  for (const record of Object.values(CHARACTER_COSTS)) {
    add(record.ascension)
    add(record.talent)
  }
  Object.values(WEAPON_COSTS).forEach(add)
  return byId
}

/**
 * Quantity for a full build (level 1 → 90, three talents 1 → 10), the same
 * for every character but the Travelers.
 */
export function fullBuildCount(entry: CostEntry): number {
  const r = entry.rarity ?? 0
  switch (categorizeCost(entry)) {
    case 'ascension-gem':
      return ({ 2: 1, 3: 9, 4: 9, 5: 6 } as Record<number, number>)[r] ?? 0
    case 'local-specialty':
      return 168
    case 'common-material':
      return ({ 1: 36, 2: 96, 3: 129 } as Record<number, number>)[r] ?? 0
    case 'boss-material':
      // Weekly boss drops are 5★ (talents), world boss drops 4★ (ascension).
      return r >= 5 ? 18 : 46
    case 'talent-book':
      return ({ 2: 9, 3: 63, 4: 114 } as Record<number, number>)[r] ?? 0
    case 'crown':
      return 3
    default:
      return 0
  }
}

/** An upcoming character's materials, known ones first, with full-build quantities. */
export function prefarmMaterials(character: UpcomingCharacter): PrefarmMaterial[] {
  return resolveMaterials(character.materials)
}

/** Its signature weapon's materials, with the counts given in the file. */
export function prefarmWeaponMaterials(character: UpcomingCharacter): PrefarmMaterial[] {
  return resolveMaterials(character.weapon?.materials ?? [], 100)
}

function resolveMaterials(list: UpcomingCharacter['materials'], idOffset = 0): PrefarmMaterial[] {
  const known = knownMaterials()
  const out = list.map((m, index): PrefarmMaterial => {
    // Not in the game yet without a known id: a stable negative stand-in.
    const id = typeof m === 'number' ? m : 'id' in m ? m.id : -(idOffset + index + 1)
    const override = typeof m === 'number' ? undefined : m.count
    const given = typeof m === 'number' ? undefined : m.name
    const base = known.get(id)
    if (!base) {
      return {
        entry: { id, name: given ?? `Nouveau matériau (n° ${id})`, count: override ?? 0, rarity: null, typeText: null },
        available: false
      }
    }
    const entry = { ...base, count: 0 }
    entry.count = override ?? fullBuildCount(entry)
    return { entry, available: true }
  })
  return out.sort((a, b) => Number(b.available) - Number(a.available))
}

const plain = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/**
 * Whether the character data (genshin-db) already has this character: it then
 * lives with the other characters, with its real materials, and leaves Préfarm.
 */
export function inCharacterData(character: UpcomingCharacter): boolean {
  const key = plain(character.name)
  return CHARACTERS.some((c) => plain(c.name) === key || (c.nameEn != null && plain(c.nameEn) === key))
}

/** Days until the release date (negative once out), or null without a date. */
export function daysUntil(release: string | undefined, now = new Date()): number | null {
  if (!release) return null
  const date = new Date(`${release}T00:00:00`)
  if (Number.isNaN(date.getTime())) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((date.getTime() - today.getTime()) / 86400000)
}

/**
 * Everything the given upcoming characters need (their own materials and
 * their signature weapons'), summed per material: what can be farmed now and
 * what can't yet (matched by name, as those may have no id).
 */
export function prefarmTotal(characters: UpcomingCharacter[]): { available: CostEntry[]; missing: CostEntry[] } {
  const available = new Map<number, CostEntry>()
  const missing = new Map<string, CostEntry>()
  for (const character of characters) {
    for (const { entry, available: ok } of [...prefarmMaterials(character), ...prefarmWeaponMaterials(character)]) {
      const prev = ok ? available.get(entry.id) : missing.get(entry.name)
      if (prev) prev.count += entry.count
      else if (ok) available.set(entry.id, { ...entry })
      else missing.set(entry.name, { ...entry })
    }
  }
  return { available: [...available.values()], missing: [...missing.values()] }
}
