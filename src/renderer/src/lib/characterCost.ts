import type { CostEntry, CharacterCostRecord } from '../../../shared/characterTypes'
export type { CostEntry, CharacterCostRecord }

export type CostCategory =
  | 'mora'
  | 'ascension-gem'
  | 'exp-book'
  | 'local-specialty'
  | 'common-material'
  | 'boss-material'
  | 'talent-book'
  | 'weapon-material'
  | 'crown'
  | 'other'

/** The Crown of Insight's id is constant across the whole game (a single shared
 *  currency-like item) — more reliable to match on than its name, which
 *  genshin-db has inconsistently localized ("Couronne de la sagesse" vs
 *  "Couronne de perspicacité") across different data pulls. */
const CROWN_OF_INSIGHT_ID = 104319

/**
 * Buckets a cost entry by role, purely from genshin-db's `typeText` (and id
 * for the one currency-like exception) — the same discriminators the backend
 * fetcher (main/characterFetch.ts) and lib/farmSources.ts use, so this stays
 * consistent without per-character name lists.
 */
export function categorizeCost(entry: CostEntry): CostCategory {
  if (entry.name === 'Mora') return 'mora'
  if (entry.id === CROWN_OF_INSIGHT_ID) return 'crown'
  switch (entry.typeText) {
    case "Matériau d'élévation de personnage":
      return 'ascension-gem'
    case "Matériau d'EXP de personnage":
      return 'exp-book'
    case "Matériau d'amélioration de personnage et d'arme":
      return 'common-material'
    case "Matériau d'amélioration de personnage":
      return 'boss-material'
    case "Matériau d'aptitude de personnage":
      return 'talent-book'
    case "Matériau d'élévation d'arme":
      return 'weapon-material'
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

/**
 * EXP to go from level N to N+1 (index 0 = 1→2 … index 88 = 89→90), from the
 * game's AvatarLevelExcelConfigData. Unchanged since release; sums to the
 * well-known 8,362,650 EXP for 1→90.
 */
const LEVEL_EXP = [
  1000, 1325, 1700, 2150, 2625, 3150, 3725, 4350, 5000, 5700, 6450, 7225, 8050, 8925, 9825, 10750, 11725, 12725,
  13775, 14875, 16800, 18000, 19250, 20550, 21875, 23250, 24650, 26100, 27575, 29100, 30650, 32250, 33875, 35550,
  37250, 38975, 40750, 42575, 44425, 46300, 50625, 52700, 54775, 56900, 59075, 61275, 63525, 65800, 68125, 70475,
  76500, 79050, 81650, 84275, 86950, 89650, 92400, 95175, 98000, 100875, 108950, 112050, 115175, 118325, 121525,
  124775, 128075, 131400, 134775, 138175, 148700, 152375, 156075, 159825, 163600, 167425, 171300, 175225, 179175,
  183175, 216225, 243025, 273100, 306800, 344600, 386950, 434425, 487625, 547200
]

/** Character EXP needed to go from `fromLevel` to `toLevel` (1-90). */
export function expBetween(fromLevel: number, toLevel: number): number {
  let total = 0
  for (let lvl = Math.max(1, fromLevel); lvl < Math.min(90, toLevel); lvl++) total += LEVEL_EXP[lvl - 1]
  return total
}

/** The three character EXP books, biggest first (genshin-db ids, for icons). */
export const EXP_BOOKS = [
  { id: 104003, name: 'Expérience du héros', exp: 20000, rarity: 4 },
  { id: 104002, name: "Expérience de l'aventurier", exp: 5000, rarity: 3 },
  { id: 104001, name: 'Conseils du vagabond', exp: 1000, rarity: 2 }
] as const

/**
 * Books to cover `exp`: as many Hero's Wit as fit, then Adventurer's
 * Experience, then Wanderer's Advice rounded up (a little EXP is wasted at
 * the end, as in game). Leveling also costs 1 Mora per 5 EXP.
 */
export function expBooksFor(exp: number): { books: CostEntry[]; mora: number } {
  let left = exp
  const books: CostEntry[] = []
  EXP_BOOKS.forEach((b, i) => {
    const last = i === EXP_BOOKS.length - 1
    const n = last ? Math.ceil(left / b.exp) : Math.floor(left / b.exp)
    left -= n * b.exp
    if (n > 0) books.push({ id: b.id, name: b.name, count: n, rarity: b.rarity, typeText: "Matériau d'EXP de personnage" })
  })
  return { books, mora: Math.ceil(exp / 5) }
}
