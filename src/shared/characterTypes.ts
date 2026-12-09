export interface CharacterEntry {
  name: string
  element: string
  rarity: number
  icon: string
  specialty: string | null
  commonFamilyKey: string | null
}

export interface CostEntry {
  id: number
  name: string
  count: number
  /** 1-5, or null for items with no in-game rarity (Mora, local specialties). */
  rarity: number | null
  /** genshin-db's raw material type string (French) — drives categorizeCost(). */
  typeText: string | null
}

/**
 * `ascension[i]` = cost of the step from ascension phase `i` to `i + 1` (6 entries).
 * `talent[i]` = cost of the step from talent level `i + 1` to `i + 2` (9 entries).
 */
export interface CharacterCostRecord {
  ascension: CostEntry[][] | null
  talent: CostEntry[][] | null
}

export interface CharacterDataPayload {
  fetchedAt: number
  characters: CharacterEntry[]
  costs: Record<string, CharacterCostRecord>
  /** genshin-db "sources" per material (French name), e.g. ["Butin d'Opritchniki Fatui", ...]. */
  materialSources: Record<string, string[]>
  /** Weekdays (0 = Sunday) each talent book ("Enseignement de ...") can be farmed. */
  talentBookDays: Record<string, number[]>
  /** English name per material (French name key): fallback for matching map
   *  labels whose French translation differs from genshin-db's. */
  englishNames: Record<string, string>
}
