import type { CostEntry, CharacterCostRecord } from '../../../shared/characterTypes'
export type { CostEntry, CharacterCostRecord }

export type CostCategory =
  | 'mora'
  | 'ascension-gem'
  | 'local-specialty'
  | 'common-material'
  | 'boss-material'
  | 'talent-book'
  | 'crown'
  | 'other'

/** The Crown of Insight's id is constant across the whole game (a single shared
 *  currency-like item) — more reliable to match on than its name, which
 *  genshin-db has inconsistently localized ("Couronne de la sagesse" vs
 *  "Couronne de perspicacité") across different data pulls. */
const CROWN_OF_INSIGHT_ID = 104319

/**
 * Buckets a cost entry by role, purely from genshin-db's `typeText` (and id
 * for the one currency-like exception) — the same discriminators used by
 * scripts/gen-character-costs.mjs to find each character's boss material, so
 * this stays consistent with that logic without duplicating per-character
 * name lists.
 */
export function categorizeCost(entry: CostEntry): CostCategory {
  if (entry.name === 'Mora') return 'mora'
  if (entry.id === CROWN_OF_INSIGHT_ID) return 'crown'
  switch (entry.typeText) {
    case "Matériau d'élévation de personnage":
      return 'ascension-gem'
    case "Matériau d'amélioration de personnage et d'arme":
      return 'common-material'
    case "Matériau d'amélioration de personnage":
      return 'boss-material'
    case "Matériau d'aptitude de personnage":
      return 'talent-book'
    default:
      return /^Produit d(e |')/.test(entry.typeText ?? '') ? 'local-specialty' : 'other'
  }
}

/** Character level at which each of the 6 ascension phases unlocks (20/40/50/60/70/80). */
export const ASCEND_LEVEL_THRESHOLDS = [20, 40, 50, 60, 70, 80]

/** How many ascension phases have already been crossed by the time a character reaches `level`. */
export function ascensionPhaseForLevel(level: number): number {
  return ASCEND_LEVEL_THRESHOLDS.filter((threshold) => threshold <= level).length
}

function mergeSlice(phases: CostEntry[][], startIdx: number, endIdx: number): CostEntry[] {
  const totals = new Map<string, CostEntry>()
  const start = Math.max(0, startIdx)
  const end = Math.min(phases.length, endIdx)
  for (let i = start; i < end; i++) {
    for (const entry of phases[i]) {
      const existing = totals.get(entry.name)
      if (existing) existing.count += entry.count
      else totals.set(entry.name, { ...entry })
    }
  }
  return [...totals.values()]
}

/** Sum of ascension costs going from `fromPhase` to `toPhase` (0-6, toPhase > fromPhase). */
export function sumAscension(ascension: CostEntry[][], fromPhase: number, toPhase: number): CostEntry[] {
  return mergeSlice(ascension, fromPhase, toPhase)
}

/** Same as sumAscension, but expressed in character level (1-90) rather than phase index. */
export function sumAscensionByLevel(ascension: CostEntry[][], fromLevel: number, toLevel: number): CostEntry[] {
  return sumAscension(ascension, ascensionPhaseForLevel(fromLevel), ascensionPhaseForLevel(toLevel))
}

/** Sum of talent costs going from `fromLevel` to `toLevel` (1-10, toLevel > fromLevel). */
export function sumTalent(talent: CostEntry[][], fromLevel: number, toLevel: number): CostEntry[] {
  return mergeSlice(talent, fromLevel - 1, toLevel - 1)
}

/** Merges several cost lists (e.g. ascension + 3 talents) into one grand total, summed by name. */
export function mergeCosts(...lists: CostEntry[][]): CostEntry[] {
  const totals = new Map<string, CostEntry>()
  for (const list of lists) {
    for (const entry of list) {
      const existing = totals.get(entry.name)
      if (existing) existing.count += entry.count
      else totals.set(entry.name, { ...entry })
    }
  }
  return [...totals.values()]
}

/**
 * Public CDN URL for an item's icon, given its genshin-db numeric id.
 * HoYoLAB's own `act-webstatic.../equip/` path (tried first, historically)
 * 404s for a chunk of items — talent books among them — despite genshin-db
 * reporting a normal `UI_ItemIcon_<id>` filename for them. Project Amber's
 * asset mirror (gi.yatta.moe) has full coverage for every id checked,
 * including those, so it's the one actually used.
 */
export function materialIconUrl(id: number): string {
  return `https://gi.yatta.moe/assets/UI/UI_ItemIcon_${id}.png`
}
