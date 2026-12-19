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
  /** The skin worn (Enka costume store), absent with the default outfit. */
  costume?: { icon: string | null; art: string | null } | null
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
    /** Image names from Enka's stores (« UI_NameCardPic_Bp1_P », « UI_AvatarIcon_Ambor_Circle »). */
    namecard?: string | null
    picture?: string | null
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

/** One member of a team (genshin-builds.com, src-tauri/src/teams.rs). Ids are the site's slugs. */
export interface TeamMember {
  id: string
  /** Everything below is missing when the site doesn't describe this member here (see getMemberBuild). */
  role?: string
  element?: string
  /** Minimum constellation the team assumes. */
  c_min?: number
  /** In English on the site. */
  description?: string
  weapons?: string[]
  artifacts?: string[]
  /** Keys as on the site: sand, globet (sic), circlet. English stat names. */
  main_stats?: Record<string, string[]>
  sub_stats?: string[]
}

export interface Team {
  /** Empty for teams from the usage statistics. */
  name: string
  tier: string
  description: string
  core_idea?: string
  /** Steps with <b>, <skill>, <element>… tags; often empty. */
  rotation: string[]
  is_f2p: boolean
  characters: TeamMember[]
  /** Spiral Abyss statistics: share of the players owning the four who used the team. */
  usage?: { rate: number; uses: number; cycles: number }
}

export interface TeamsPayload {
  teams: Team[]
  characters: Record<string, { id: string; name: string; rarity: number; element: { id: string; name: string } }>
  weapons: Record<string, { id: string; name: string; rarity: number; stats?: { primary: string; secondary: string } }>
  artifacts: Record<string, { id: string; name: string; two_pc?: string; four_pc?: string }>
  roles: Record<string, string>
  /** Game versions the statistics cover; null without statistics. */
  usage?: { from: string | null; to: string | null } | null
  slug: string
  fetchedAt: number
}

/** An active promo code (src-tauri/src/codes.rs). Reward names in French when Project Amber knows them. */
export interface PromoCode {
  id: number
  code: string
  rewards: { name: string; count: number | null; icon: string | null }[]
}

/** A character's constellations and talent scaling (Project Amber, src-tauri/src/builds.rs). */
export interface ConstellationData {
  constellations: {
    name: string
    description: string
    icon: string
    /** C3/C5: the talent raised and by how many levels. */
    boost: { talent: 'normal' | 'skill' | 'burst' | null; levels: number } | null
  }[]
  talents: Partial<
    Record<
      'normal' | 'skill' | 'burst',
      { name: string; lines: { label: string; format: string; params: number[] }[]; levels: number[][] }
    >
  >
  /**
   * Team bonuses the character takes part in (Hexerei : Rituel secret…): the
   * least members needed and what it gives this character. Missing on older caches.
   */
  teamBonuses?: { name: string; needs: number; effect: string; talent: string }[]
}

/** Published gcsim simulations including a character (src-tauri/src/sims.rs). */
export interface TeamSims {
  /** team: [gcsim name, constellation] per member; dps: mean DPS on one target. */
  sims: { team: [string, number][]; dps: number }[]
}

/** A wish banner (api.ennead.cc, src-tauri/src/banners.rs). Ids are the game's (same as Enka and Amber). */
export interface Banner {
  id: number
  kind: 'character' | 'weapon' | 'chronicled'
  version: string
  /** ms */
  start: number | null
  end: number | null
  characters: { id: number; rarity: number; name: string }[]
  weapons: { id: number; rarity: number; name: string }[]
}

/** A character's recommended gear as a team member (genshin-builds.com). */
export type MemberBuild = { member: TeamMember } & Pick<TeamsPayload, 'characters' | 'weapons' | 'artifacts' | 'roles'>
