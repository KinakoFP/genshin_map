export interface CharacterEntry {
  name: string
  /** English name (genshin-db): matches the community build sheet (lib/talentPriority.ts).
   *  Missing on data cached or bundled before it existed. */
  nameEn?: string
  element: string
  rarity: number
  /** "Épée à une main", "Arc"…: same text as WeaponEntry.type. Missing on older cached data. */
  weaponType?: string | null
  icon: string
  specialty: string | null
  commonFamilyKey: string | null
}

export interface WeaponEntry {
  name: string
  nameEn: string
  rarity: number
  /** "Épée à une main", "Arc"… */
  type: string | null
  icon: string | null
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
  /** Every weapon with ascension costs, 5★ first. Missing on older cached data. */
  weapons?: WeaponEntry[]
  /** `weaponCosts[name][i]` = cost of ascension phase i → i + 1 (6 phases, 4 for 1-2★). */
  weaponCosts?: Record<string, CostEntry[][]>
  /** Weekdays (0 = Sunday) each weapon ascension material's domain offers it. */
  weaponMaterialDays?: Record<string, number[]>
  /** Character name -> its signature weapon's name. */
  signatureWeapons?: Record<string, string>
}

/** Raw CSV of each element tab of the community build sheet, parsed by lib/talentPriority.ts. */
export interface TalentSheetsPayload {
  fetchedAt: number
  sheets: Record<string, string>
}
