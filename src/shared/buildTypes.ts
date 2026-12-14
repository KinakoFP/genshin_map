/** Names from Project Amber (src-tauri/src/builds.rs): French name, English one as `en`. */
export interface BuildNames {
  avatars: Record<string, { name: string; en: string; icon: string; element: string; rank: number; weaponType: string }>
  weapons: Record<string, { name: string; en: string; icon: string; rank: number; type: string }>
  /** `two`: the 2-piece bonus, in French. */
  sets: Record<string, { name: string; en: string; icon: string; two: string | null; four?: string | null }>
}

/** `prop` as Enka writes it, e.g. FIGHT_PROP_CRITICAL. */
export interface ShowcaseStat {
  prop: string
  value: number
}

export interface ShowcaseArtifact {
  /** EQUIP_BRACER (fleur), EQUIP_NECKLACE (plume), EQUIP_SHOES (sablier), EQUIP_RING (coupe), EQUIP_DRESS (couronne). */
  slot: string
  setId: number
  icon: string
  rank: number
  level: number | null
  main: ShowcaseStat
  subs: ShowcaseStat[]
}

export interface ShowcaseAvatar {
  id: number
  level: number | null
  ascension: number
  constellation: number
  friendship: number | null
  /** Skill id -> level, without constellation bonuses. */
  skills: Record<string, number>
  /** Normal attack, skill and burst ids, in that order (empty if unknown). */
  talentOrder: number[]
  /** Final stats, by Enka fight prop id (see lib/showcase.ts). */
  props: Record<string, number>
  weapon: { id: number; level: number; refine: number; icon: string; rank: number; stats: ShowcaseStat[] } | null
  artifacts: ShowcaseArtifact[]
}

export interface Showcase {
  uid: string
  fetchedAt: number
  ttl: number
  player: {
    nickname: string
    level: number
    worldLevel: number | null
    signature: string | null
    achievements: number | null
    abyss: string | null
    avatarId: number | null
    shown: { id: number; level: number }[]
  }
  /** Empty when the player hides character details in their profile. */
  avatars: ShowcaseAvatar[]
}

/** One weapon for the simulator (src-tauri/src/builds.rs load_weapon), at level 90. */
export interface WeaponSim {
  id: number
  name: string
  icon: string
  rank: number
  type: string
  baseAtk: number
  /** Percent stats as fractions (0.221 = 22,1 %), as Project Amber gives them. */
  sub: { prop: string; value: number } | null
  /** Passive text at R1…R5, with <color=…> tags around the values. */
  passive: { name: string | null; ranks: string[] }
  /** Flavour text, as on the weapon's page in game. */
  description?: string | null
}
