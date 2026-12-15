import type { ShowcaseAvatar, WeaponSim } from '../../../shared/buildTypes'
import { ELEMENT_DMG, STAT_LABEL, statOf, type StatKey } from './builds'

/**
 * Weapon simulator (« Ma vitrine »): a showcase character's final stats with
 * another weapon at level 90. The current weapon's base ATK, substat and
 * always-on passive are taken out of Enka's final stats, the new one's put
 * in; anything else (buffs, set bonuses) stays as the game counted it.
 */

/** Enka fight prop that holds each stat (percent stats as fractions). */
export const PROP_OF: Partial<Record<StatKey, string>> = {
  HP: '2',
  HP_PERCENT: '3',
  ATTACK: '5',
  ATTACK_PERCENT: '6',
  DEFENSE: '8',
  DEFENSE_PERCENT: '9',
  CRITICAL: '20',
  CRITICAL_HURT: '22',
  CHARGE_EFFICIENCY: '23',
  HEAL_ADD: '26',
  ELEMENT_MASTERY: '28',
  PHYSICAL_ADD_HURT: '30',
  FIRE_ADD_HURT: '40',
  ELEC_ADD_HURT: '41',
  WATER_ADD_HURT: '42',
  GRASS_ADD_HURT: '43',
  WIND_ADD_HURT: '44',
  ROCK_ADD_HURT: '45',
  ICE_ADD_HURT: '46'
}
const FLAT = new Set<StatKey>(['HP', 'ATTACK', 'DEFENSE', 'ELEMENT_MASTERY'])

/** Passive text without the game's <color> tags. */
export const plainPassive = (text: string): string =>
  text
    .replace(/<\/?color[^>]*>/g, '')
    .replace(/\{NON_BREAK_SPACE\}/g, ' ')
    .replace(/^#/, '')

/** Words that make an effect depend on something (not counted in the stats). */
const CONDITION =
  /lorsqu|après|pendant|quand|\bsi\b|chaque|cumul|en fonction|une fois|toutes les|durant|lors d|tant que|pour chaque|à proximité|lorsque/i
/** The effect reaches the whole team. */
export const TEAM = /équipe|tous les personnages|personnages à proximité|membres/i

const num = (s: string): number => Number(s.replace(/\s/g, '').replace(',', '.'))

/** Stat bonuses of a passive that are always on (counted on the character screen). */
export function permanentBonuses(text: string, element?: string): { key: StatKey; value: number }[] {
  const out: { key: StatKey; value: number }[] = []
  const plain = plainPassive(text)
  if (/aléatoire/i.test(plain)) return out
  for (const sentence of plain.split(/(?<=\.)\s+/)) {
    // « Récital : augmente l'ATQ… » = one of several states (often random), not always on.
    if (CONDITION.test(sentence) || TEAM.test(sentence) || /^[^.:]{1,40} : /.test(sentence)) continue
    const t = sentence.toLowerCase()
    const pct = (re: RegExp, key: StatKey): void => {
      const m = re.exec(t)
      if (m) out.push({ key, value: num(m[1]) / 100 })
    }
    pct(/augmente l'atq de ([\d,]+)\s*%/, 'ATTACK_PERCENT')
    pct(/(?:augmente les pv(?: max)?|les pv(?: max)? sont augmentés) de ([\d,]+)\s*%/, 'HP_PERCENT')
    pct(/augmente la déf de ([\d,]+)\s*%/, 'DEFENSE_PERCENT')
    pct(/augmente le taux crit de ([\d,]+)\s*%/, 'CRITICAL')
    pct(/augmente les dgt crit de ([\d,]+)\s*%/, 'CRITICAL_HURT')
    pct(/augmente la recharge d'énergie de ([\d,]+)\s*%/, 'CHARGE_EFFICIENCY')
    pct(/augmente le bonus de soins de ([\d,]+)\s*%/, 'HEAL_ADD')
    const elem = /bonus de dgt élémentaires? de ([\d,]+)\s*%/.exec(t)
    if (elem && element && ELEMENT_DMG[element]) out.push({ key: ELEMENT_DMG[element], value: num(elem[1]) / 100 })
    const em = /augmente la maîtrise élémentaire de ([\d,]+)\s*pts/.exec(t)
    if (em) out.push({ key: 'ELEMENT_MASTERY', value: num(em[1]) })
  }
  return out
}

/** Stats of the current weapon as Enka gives them (percent numbers → fractions). */
function currentWeaponStats(a: ShowcaseAvatar): {
  base: number
  sub: { key: StatKey; value: number } | null
} {
  let base = 0
  let sub: { key: StatKey; value: number } | null = null
  for (const s of a.weapon?.stats ?? []) {
    if (s.prop === 'FIGHT_PROP_BASE_ATTACK') base = s.value
    else {
      const key = statOf(s.prop)
      sub = { key, value: FLAT.has(key) ? s.value : s.value / 100 }
    }
  }
  return { base, sub }
}

export interface SimStat {
  key: StatKey | 'HP_TOTAL' | 'ATK_TOTAL' | 'DEF_TOTAL'
  label: string
  before: number
  after: number
  percent: boolean
}

/**
 * Final stats with `next` at `refine` instead of the current weapon.
 * `current` is the current weapon's sim data (for its passive), if loaded.
 */
function swap(
  a: ShowcaseAvatar,
  element: string,
  current: WeaponSim | null,
  next: WeaponSim,
  refine: number
): { p: Record<string, number>; t0: { hp: number; atk: number; def: number }; t1: { hp: number; atk: number; def: number } } {
  const p = { ...a.props }
  const get = (id: string): number => p[id] ?? 0
  const add = (key: StatKey, value: number): void => {
    const id = PROP_OF[key]
    if (id) p[id] = get(id) + value
  }
  const totals = (): { hp: number; atk: number; def: number } => ({
    hp: get('1') * (1 + get('3')) + get('2'),
    atk: get('4') * (1 + get('6')) + get('5'),
    def: get('7') * (1 + get('9')) + get('8')
  })
  const t0 = totals()

  // Take the current weapon out…
  const cur = currentWeaponStats(a)
  p['4'] = get('4') - cur.base
  if (cur.sub) add(cur.sub.key, -cur.sub.value)
  if (current && a.weapon) {
    const text = current.passive.ranks[Math.min(a.weapon.refine, current.passive.ranks.length) - 1] ?? ''
    for (const b of permanentBonuses(text, element)) add(b.key, -b.value)
  }
  // …and the new one in.
  p['4'] = get('4') + next.baseAtk
  if (next.sub) {
    const key = statOf(next.sub.prop)
    add(key, next.sub.value)
  }
  const text = next.passive.ranks[Math.min(refine, next.passive.ranks.length) - 1] ?? ''
  for (const b of permanentBonuses(text, element)) add(b.key, b.value)
  const t1 = totals()
  return { p, t0, t1 }
}

/**
 * Final stats (Enka prop ids) with `next` at `refine` instead of the current
 * weapon: totals 2000-2002 moved by the change, like the character screen.
 */
export function simulatedProps(
  a: ShowcaseAvatar,
  element: string,
  current: WeaponSim | null,
  next: WeaponSim,
  refine: number
): Record<string, number> {
  const { p, t0, t1 } = swap(a, element, current, next, refine)
  return {
    ...p,
    '2000': (a.props['2000'] ?? 0) + t1.hp - t0.hp,
    '2001': (a.props['2001'] ?? 0) + t1.atk - t0.atk,
    '2002': (a.props['2002'] ?? 0) + t1.def - t0.def
  }
}

export function simulate(
  a: ShowcaseAvatar,
  element: string,
  current: WeaponSim | null,
  next: WeaponSim,
  refine: number
): SimStat[] {
  const before = { ...a.props }
  const { p, t0, t1 } = swap(a, element, current, next, refine)
  const get = (id: string): number => p[id] ?? 0

  const total = (id: string, delta: number): number => (a.props[id] ?? 0) + delta
  const rows: SimStat[] = [
    {
      key: 'HP_TOTAL',
      label: 'PV max',
      before: before['2000'] ?? 0,
      after: total('2000', t1.hp - t0.hp),
      percent: false
    },
    {
      key: 'ATK_TOTAL',
      label: 'ATQ',
      before: before['2001'] ?? 0,
      after: total('2001', t1.atk - t0.atk),
      percent: false
    },
    {
      key: 'DEF_TOTAL',
      label: 'DÉF',
      before: before['2002'] ?? 0,
      after: total('2002', t1.def - t0.def),
      percent: false
    }
  ]
  const pctRow = (key: StatKey, label: string, always = true): void => {
    const id = PROP_OF[key]!
    const b = (before[id] ?? 0) * (FLAT.has(key) ? 1 : 100)
    const n = get(id) * (FLAT.has(key) ? 1 : 100)
    if (always || b > 0 || n > 0) rows.push({ key, label, before: b, after: n, percent: !FLAT.has(key) })
  }
  pctRow('ELEMENT_MASTERY', 'Maîtrise élémentaire')
  pctRow('CRITICAL', 'Taux CRIT')
  pctRow('CRITICAL_HURT', 'DGT CRIT')
  pctRow('CHARGE_EFFICIENCY', "Recharge d'énergie")
  const dmg = ELEMENT_DMG[element]
  if (dmg) pctRow(dmg, STAT_LABEL[dmg])
  pctRow('PHYSICAL_ADD_HURT', 'Bonus DGT physiques', false)
  pctRow('HEAL_ADD', 'Bonus de soins', false)
  return rows
}
