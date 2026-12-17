/** Quest guide data (src-tauri/src/quests.rs, from Project Amber). */

/** aq: Archon, lq: Story (legend), wq: World, eq: Event, iq: other. */
export type QuestType = 'aq' | 'lq' | 'wq' | 'eq' | 'iq'

export interface QuestListItem {
  id: number
  type: QuestType | null
  /** "Prologue - Acte 1", "Pavo Ocellus - Acte 1"… (may be empty). */
  chapter: string | null
  title: string
  /** Chapter icon name (UI_ChapterIcon_…), may be null. */
  icon: string | null
  /** Region (Archon), character (Story), … */
  group: string | null
  /** English name: builds the wiki link. */
  route: string
  /** Number of steps. */
  count: number
  /** Game version it came out in (57 = 5.7), null when not known. */
  version?: number | null
}

export interface QuestListPayload {
  quests: QuestListItem[]
  /** Reward items: id → name, icon, rarity. */
  items: Record<string, { name: string; icon: string; rank: number }>
}

export interface QuestStep {
  id: number
  title: string
  description: string
  /** [itemId, count, icon, rarity] (icon and rarity may be missing on old caches). */
  rewards: [number, number, string?, number?][]
  npcs: string[]
  /** Objective verbs ("parlez", "éliminez"…) and how many times each (time estimate). */
  acts?: Record<string, number>
  /** Dialogue size, every branch included. */
  lines?: number
  chars?: number
}

export type QuestDetails = Record<string, { steps: QuestStep[] }>

export interface QuestSyncProgress {
  phase: 'details' | 'points'
  done: number
  total: number
}
