import type { BuildNames, ShowcaseArtifact, ShowcaseAvatar } from '../../../shared/buildTypes'
import { nameKey, type RankedLine, type TalentBuild, type TalentKey } from './talentPriority'

/**
 * Reads the community build sheet (English, lib/talentPriority.ts) with game
 * names and icons (Project Amber, src-tauri/src/builds.rs), and checks a
 * showcase character (Enka.Network) against it.
 */

const ASSETS = 'https://gi.yatta.moe/assets/UI'
export const iconUrl = (icon: string): string =>
  icon.startsWith('UI_RelicIcon') ? `${ASSETS}/reliquary/${icon}.png` : `${ASSETS}/${icon}.png`
export const splashUrl = (avatarIcon: string): string =>
  `${ASSETS}/${avatarIcon.replace('UI_AvatarIcon_', 'UI_Gacha_AvatarImg_')}.png`

// ---- Stats ----

export type StatKey =
  | 'HP'
  | 'HP_PERCENT'
  | 'ATTACK'
  | 'ATTACK_PERCENT'
  | 'DEFENSE'
  | 'DEFENSE_PERCENT'
  | 'CRITICAL'
  | 'CRITICAL_HURT'
  | 'CHARGE_EFFICIENCY'
  | 'ELEMENT_MASTERY'
  | 'HEAL_ADD'
  | 'PHYSICAL_ADD_HURT'
  | 'FIRE_ADD_HURT'
  | 'ELEC_ADD_HURT'
  | 'WATER_ADD_HURT'
  | 'GRASS_ADD_HURT'
  | 'WIND_ADD_HURT'
  | 'ROCK_ADD_HURT'
  | 'ICE_ADD_HURT'

export const STAT_LABEL: Record<StatKey, string> = {
  HP: 'PV',
  HP_PERCENT: 'PV %',
  ATTACK: 'ATQ',
  ATTACK_PERCENT: 'ATQ %',
  DEFENSE: 'DÉF',
  DEFENSE_PERCENT: 'DÉF %',
  CRITICAL: 'Taux CRIT',
  CRITICAL_HURT: 'DGT CRIT',
  CHARGE_EFFICIENCY: "Recharge d'énergie",
  ELEMENT_MASTERY: 'Maîtrise élémentaire',
  HEAL_ADD: 'Bonus de soins',
  PHYSICAL_ADD_HURT: 'Bonus DGT physiques',
  FIRE_ADD_HURT: 'Bonus DGT Pyro',
  ELEC_ADD_HURT: 'Bonus DGT Électro',
  WATER_ADD_HURT: 'Bonus DGT Hydro',
  GRASS_ADD_HURT: 'Bonus DGT Dendro',
  WIND_ADD_HURT: 'Bonus DGT Anémo',
  ROCK_ADD_HURT: 'Bonus DGT Géo',
  ICE_ADD_HURT: 'Bonus DGT Cryo'
}

const PERCENT = new Set<StatKey>([
  'HP_PERCENT',
  'ATTACK_PERCENT',
  'DEFENSE_PERCENT',
  'CRITICAL',
  'CRITICAL_HURT',
  'CHARGE_EFFICIENCY',
  'HEAL_ADD',
  'PHYSICAL_ADD_HURT',
  'FIRE_ADD_HURT',
  'ELEC_ADD_HURT',
  'WATER_ADD_HURT',
  'GRASS_ADD_HURT',
  'WIND_ADD_HURT',
  'ROCK_ADD_HURT',
  'ICE_ADD_HURT'
])

/** "FIGHT_PROP_CRITICAL" → "CRITICAL". */
export const statOf = (prop: string): StatKey => prop.replace('FIGHT_PROP_', '') as StatKey

export function formatStat(key: StatKey, value: number): string {
  if (PERCENT.has(key)) return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
  return Math.round(value).toLocaleString('fr-FR')
}

/** Amber element → its damage bonus. */
export const ELEMENT_DMG: Record<string, StatKey> = {
  Fire: 'FIRE_ADD_HURT',
  Electric: 'ELEC_ADD_HURT',
  Water: 'WATER_ADD_HURT',
  Grass: 'GRASS_ADD_HURT',
  Wind: 'WIND_ADD_HURT',
  Rock: 'ROCK_ADD_HURT',
  Ice: 'ICE_ADD_HURT'
}
const ELEMENT_WORD: Record<string, StatKey> = {
  pyro: 'FIRE_ADD_HURT',
  electro: 'ELEC_ADD_HURT',
  hydro: 'WATER_ADD_HURT',
  dendro: 'GRASS_ADD_HURT',
  anemo: 'WIND_ADD_HURT',
  geo: 'ROCK_ADD_HURT',
  cryo: 'ICE_ADD_HURT'
}

/**
 * Stats named in a sheet cell, e.g. "Crit Rate / DMG" → taux et DGT CRIT,
 * "Energy Recharge until requirement is met" → recharge.
 */
export function statKeys(text: string, element?: string): StatKey[] {
  const out: StatKey[] = []
  const add = (k: StatKey): void => {
    if (!out.includes(k)) out.push(k)
  }
  let lastCrit = false
  for (const raw of text.split(/\/|≈|=/)) {
    const t = raw.replace(/\*+/g, '').replace(/\(.*?\)|\[.*?\]/g, '').trim().toLowerCase()
    if (!t) continue
    const crit = /crit/.test(t)
    if (/crit\s*rate/.test(t)) add('CRITICAL')
    if (/crit\s*(dmg|damage)/.test(t)) add('CRITICAL_HURT')
    if (/^crit$/.test(t)) {
      add('CRITICAL')
      add('CRITICAL_HURT')
    }
    if (/^(dmg|damage)$/.test(t) && lastCrit) add('CRITICAL_HURT')
    if (/energy recharge|^er%?$/.test(t)) add('CHARGE_EFFICIENCY')
    if (/elemental mastery|^em$/.test(t)) add('ELEMENT_MASTERY')
    if (/flat hp/.test(t)) add('HP')
    else if (/hp/.test(t)) add('HP_PERCENT')
    if (/flat atk/.test(t)) add('ATTACK')
    else if (/atk/.test(t)) add('ATTACK_PERCENT')
    if (/flat def/.test(t)) add('DEFENSE')
    else if (/def/.test(t)) add('DEFENSE_PERCENT')
    if (/heal/.test(t)) add('HEAL_ADD')
    if (/physical/.test(t)) add('PHYSICAL_ADD_HURT')
    const el = /(pyro|electro|hydro|dendro|anemo|geo|cryo)\s*(dmg|damage)/.exec(t)
    if (el) add(ELEMENT_WORD[el[1]])
    else if (/elemental (dmg|damage)/.test(t) && element && ELEMENT_DMG[element]) add(ELEMENT_DMG[element])
    lastCrit = crit
  }
  return out
}

export type MainSlot = 'sands' | 'goblet' | 'circlet'
export const SLOT_OF: Record<string, MainSlot | 'flower' | 'plume'> = {
  EQUIP_BRACER: 'flower',
  EQUIP_NECKLACE: 'plume',
  EQUIP_SHOES: 'sands',
  EQUIP_RING: 'goblet',
  EQUIP_DRESS: 'circlet'
}
export const SLOT_LABEL: Record<MainSlot | 'flower' | 'plume', string> = {
  flower: 'Fleur',
  plume: 'Plume',
  sands: 'Sablier',
  goblet: 'Coupe',
  circlet: 'Couronne'
}

/** "Sands - ATK% / EM" lines → stats wanted on each slot. */
export function mainStatsOf(build: TalentBuild, element?: string): { slot: MainSlot; keys: StatKey[]; text: string }[] {
  const out: { slot: MainSlot; keys: StatKey[]; text: string }[] = []
  for (const line of build.mainStats) {
    const m = /^(sands|goblet|circlet)\s*[-–:]\s*(.+)$/i.exec(line.trim())
    if (!m) continue
    out.push({ slot: m[1].toLowerCase() as MainSlot, keys: statKeys(m[2], element), text: m[2].trim() })
  }
  return out
}

// ---- Names ----

export interface NameIndex {
  names: BuildNames
  weaponByEn: Map<string, string>
  setByEn: Map<string, string>
  avatarByEn: Map<string, string>
}

export function buildNameIndex(names: BuildNames): NameIndex {
  const index = (rec: Record<string, { en: string }>): Map<string, string> => {
    const m = new Map<string, string>()
    for (const [id, x] of Object.entries(rec)) if (x.en) m.set(nameKey(x.en), id)
    return m
  }
  return {
    names,
    weaponByEn: index(names.weapons),
    setByEn: index(names.sets),
    avatarByEn: index(names.avatars)
  }
}

export interface WeaponPick {
  line: RankedLine
  /** Amber weapon id when the name is known. */
  id: string | null
  name: string
  stars: number | null
  /** "[R5]": the refinement the ranking assumes. */
  refine: string | null
}

/** "Ibis Piercer (4✩) [R5]" → the weapon, its rarity and refinement. */
export function weaponPick(line: RankedLine, idx: NameIndex | null): WeaponPick {
  const stars = /\((\d)\s*✩\)/.exec(line.text)
  const refine = /\[(R\d)\]/i.exec(line.text)
  const en = line.text
    .replace(/\(.*?\)|\[.*?\]/g, '')
    .replace(/["“”]/g, '')
    .trim()
  const id = idx?.weaponByEn.get(nameKey(en)) ?? null
  return {
    line,
    id,
    name: id && idx ? idx.names.weapons[id].name : en,
    stars: stars ? Number(stars[1]) : null,
    refine: refine ? refine[1].toUpperCase() : null
  }
}

/** A 2-piece bonus named by its effect ("+18% ATK set"), or a set by name. */
export interface SetOption {
  pieces: number
  /** Amber set id, for a named set. */
  id: string | null
  /** For "+18% ATK set": the bonus any set with it gives. */
  bonus: string | null
  name: string
}

export interface SetPick {
  line: RankedLine
  options: SetOption[]
  /** "[Choose Two]": any two of the options. */
  chooseTwo: boolean
}

const BONUS_LABEL: Record<string, string> = {
  atk18: 'ATQ +18 %',
  em80: 'maîtrise élémentaire +80',
  hp20: 'PV +20 %',
  er20: "recharge d'énergie +20 %",
  heal15: 'soins +15 %',
  phys25: 'DGT physiques +25 %',
  def30: 'DÉF +30 %'
}

/** "+18% ATK set" → "atk18"; "+15% Hydro DMG set" → "dmg-hydro". */
function bonusOfSheet(text: string): string | null {
  const t = text.toLowerCase().replace(/\s+/g, ' ')
  if (!/set$/.test(t)) return null
  if (/18 ?%? ?atk|atk ?%? ?18/.test(t) || /18%? atk/.test(t)) return 'atk18'
  if (/80 em/.test(t)) return 'em80'
  if (/20% hp/.test(t)) return 'hp20'
  if (/20% (energy recharge|er)/.test(t)) return 'er20'
  if (/healing/.test(t)) return 'heal15'
  if (/physical/.test(t)) return 'phys25'
  if (/30% def/.test(t)) return 'def30'
  const el = /(pyro|electro|hydro|dendro|anemo|geo|cryo) dmg/.exec(t)
  return el ? `dmg-${el[1]}` : null
}

/** A set's 2-piece bonus (French, from Amber) → the same keys. */
export function bonusOfSet(two: string | null): string | null {
  if (!two) return null
  const t = two.toLowerCase()
  if (/atq de 18/.test(t)) return 'atk18'
  if (/maîtrise élémentaire de 80/.test(t)) return 'em80'
  if (/pv sont augmentés de 20/.test(t)) return 'hp20'
  if (/recharge d'énergie de 20/.test(t)) return 'er20'
  if (/bonus de soins de 15|soins effectués par le personnage de 15/.test(t)) return 'heal15'
  if (/dgt physiques de 25/.test(t)) return 'phys25'
  if (/déf de 30/.test(t)) return 'def30'
  const el = /bonus de dgt (pyro|électro|hydro|dendro|anémo|géo|cryo) de 15/.exec(t)
  if (!el) return null
  const word = el[1].normalize('NFD').replace(/[̀-ͯ]/g, '')
  return `dmg-${word}`
}

export function setPick(line: RankedLine, idx: NameIndex | null): SetPick {
  const options: SetOption[] = []
  const re = /([^()/\]]+?)\s*\((\d)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(line.text))) {
    const en = m[1]
      .replace(/\[.*?\]/g, '')
      .replace(/^\s*\+\s*(?=\+)/, '')
      .trim()
    const pieces = Number(m[2])
    const bonus = bonusOfSheet(en)
    const id = bonus ? null : (idx?.setByEn.get(nameKey(en)) ?? null)
    const label = bonus
      ? `Set ${BONUS_LABEL[bonus] ?? `DGT ${bonus.charAt(4).toUpperCase()}${bonus.slice(5)} +15 %`}`
      : id && idx
        ? idx.names.sets[id].name
        : en
    options.push({ pieces, id, bonus, name: label })
  }
  return { line, options, chooseTwo: /choose two/i.test(line.text) }
}

/** Sets worn: set id → pieces. */
export function setCounts(artifacts: ShowcaseArtifact[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const a of artifacts) m.set(String(a.setId), (m.get(String(a.setId)) ?? 0) + 1)
  return m
}

/** Whether the sets worn fulfil one line of the sheet. */
export function setLineMet(pick: SetPick, worn: Map<string, number>, names: BuildNames | null): boolean {
  if (pick.options.length === 0) return false
  const used = new Set<string>()
  const meets = (o: SetOption): boolean => {
    if (o.id) {
      if ((worn.get(o.id) ?? 0) >= o.pieces && !used.has(o.id)) {
        used.add(o.id)
        return true
      }
      return false
    }
    if (o.bonus && names) {
      for (const [id, n] of worn) {
        if (n >= 2 && !used.has(id) && bonusOfSet(names.sets[id]?.two ?? null) === o.bonus) {
          used.add(id)
          return true
        }
      }
    }
    return false
  }
  if (pick.chooseTwo) return pick.options.filter(meets).length >= 2
  return pick.options.every(meets)
}

// ---- Showcase check ----

/** Enka fight prop ids of the final stats. */
export const PROP_ID: Partial<Record<StatKey | 'HP_TOTAL' | 'ATK_TOTAL' | 'DEF_TOTAL', string>> = {
  HP_TOTAL: '2000',
  ATK_TOTAL: '2001',
  DEF_TOTAL: '2002',
  ELEMENT_MASTERY: '28',
  CRITICAL: '20',
  CRITICAL_HURT: '22',
  CHARGE_EFFICIENCY: '23',
  HEAL_ADD: '26',
  PHYSICAL_ADD_HURT: '30',
  FIRE_ADD_HURT: '40',
  ELEC_ADD_HURT: '41',
  WATER_ADD_HURT: '42',
  GRASS_ADD_HURT: '43',
  WIND_ADD_HURT: '44',
  ROCK_ADD_HURT: '45',
  ICE_ADD_HURT: '46'
}

/** Substats summed over the five artifacts. */
export function substatTotals(artifacts: ShowcaseArtifact[]): Map<StatKey, number> {
  const m = new Map<StatKey, number>()
  for (const a of artifacts) for (const s of a.subs) m.set(statOf(s.prop), (m.get(statOf(s.prop)) ?? 0) + s.value)
  return m
}

/** Crit value of the substats (2 × taux + DGT): the usual measure of artifact quality. */
export function critValue(artifacts: ShowcaseArtifact[]): number {
  const t = substatTotals(artifacts)
  return 2 * (t.get('CRITICAL') ?? 0) + (t.get('CRITICAL_HURT') ?? 0)
}

export function critGrade(cv: number): { label: string; tone: 'good' | 'ok' | 'bad' } {
  if (cv >= 200) return { label: 'excellents', tone: 'good' }
  if (cv >= 160) return { label: 'très bons', tone: 'good' }
  if (cv >= 120) return { label: 'corrects', tone: 'ok' }
  return { label: 'à améliorer', tone: 'bad' }
}

/** Talent levels of a showcase character, normal attack / skill / burst. */
export function talentLevels(a: ShowcaseAvatar): Partial<Record<TalentKey, number>> {
  const keys: TalentKey[] = ['normal', 'skill', 'burst']
  const out: Partial<Record<TalentKey, number>> = {}
  const ids = a.talentOrder.length === 3 ? a.talentOrder : Object.keys(a.skills).map(Number).sort((x, y) => y - x)
  ids.slice(0, 3).forEach((id, i) => {
    const lvl = a.skills[String(id)]
    if (lvl !== undefined) out[keys[i]] = lvl
  })
  return out
}
