import { ELEMENT_DMG, mainStatsOf, statKeys, type StatKey } from './builds'
import type { TalentBuild, TalentKey } from './talentPriority'
import type { ShowcaseAvatar, WeaponSim } from '../../../shared/buildTypes'
import { permanentBonuses, plainPassive, PROP_OF, simulatedProps } from './weaponSim'

/**
 * Damage estimate for comparisons (weapons, constellations) on a showcase
 * character: an index, not real DPS. It multiplies what every hit shares —
 * the stat the kit scales on, damage bonus, average crit, the amplifying
 * reaction when the build wants Elemental Mastery, enemy RES and DEF, with
 * the buffs a team usually brings — so the
 * same rotation with other stats gives the ratio between two setups.
 */

export type Scaling = 'ATK' | 'HP' | 'DEF' | 'EM'

export interface DamageProfile {
  scaling: Scaling
  crit: boolean
  /** Vaporize/Melt-style amplification counted (the build wants EM). */
  amplify: boolean
  element: string
}

/** What the build's sands and substats say the character scales on. */
export function damageProfile(build: TalentBuild | null, element: string): DamageProfile {
  const sands = build ? (mainStatsOf(build, element).find((m) => m.slot === 'sands')?.keys ?? []) : []
  const subs = build ? build.substats.flatMap((l) => statKeys(l.text, element)) : []
  const top = subs.slice(0, 3)
  const crit = !build || subs.includes('CRITICAL') || subs.includes('CRITICAL_HURT')
  const scaling: Scaling = sands.includes('HP_PERCENT')
    ? 'HP'
    : sands.includes('DEFENSE_PERCENT')
      ? 'DEF'
      : sands.length > 0 && sands.every((k) => k === 'ELEMENT_MASTERY') && !crit
        ? 'EM'
        : 'ATK'
  const amplify = scaling !== 'EM' && (sands.includes('ELEMENT_MASTERY') || top.includes('ELEMENT_MASTERY'))
  return { scaling, crit, amplify, element }
}

/** Extra multipliers outside the character's stats (constellations, weapon effects). */
export interface Extra {
  /** Added damage bonus (fraction). */
  dmg?: number
  /** Enemy RES lowered (fraction). */
  resShred?: number
  /** Enemy DEF ignored or lowered (fraction). */
  defIgnore?: number
}

const resMult = (res: number): number => (res < 0 ? 1 - res / 2 : res < 0.75 ? 1 - res : 1 / (4 * res + 1))
/** Level 90 attacker against a level 100 enemy. */
const defMult = (ignore: number): number => 190 / (190 + 200 * (1 - Math.min(0.9, ignore)))

/**
 * What a team usually gives on top of the showcase's stats (set bonuses,
 * Kazuha or Xilonen, Bennett…). Without it every bonus looks bigger than it
 * is in play, since bonuses of the same kind add up.
 */
const TEAM = { dmg: 0.4, resShred: 0.3, atk: 0.2 }

/** Damage index of a set of final stats (Enka prop ids, percent stats as fractions). */
export function damageIndex(props: Record<string, number>, profile: DamageProfile, extra: Extra = {}): number {
  const g = (id: string): number => props[id] ?? 0
  const em = g('28')
  const dmgKey = ELEMENT_DMG[profile.element]
  const dmgId = dmgKey ? PROP_OF[dmgKey] : undefined
  const dmg = 1 + (dmgId ? g(dmgId) : 0) + TEAM.dmg + (extra.dmg ?? 0)
  const crit = profile.crit ? 1 + Math.min(1, Math.max(0, g('20'))) * g('22') : 1
  const enemy = resMult(0.1 - TEAM.resShred - (extra.resShred ?? 0)) * defMult(extra.defIgnore ?? 0)
  if (profile.scaling === 'EM') return (1 + (16 * em) / (em + 2000)) * enemy * (1 + TEAM.dmg + (extra.dmg ?? 0))
  const base = profile.scaling === 'HP' ? g('2000') : profile.scaling === 'DEF' ? g('2002') : g('2001') + TEAM.atk * g('4')
  const amp = profile.amplify ? 1 + (2.78 * em) / (em + 1400) : 1
  return base * dmg * crit * amp * enemy
}

/** Relative change, e.g. 0.084 for +8,4 %. */
export const gainOf = (before: number, after: number): number => (before > 0 ? after / before - 1 : 0)

export const formatGain = (g: number): string =>
  `${g >= 0 ? '+' : '−'}${Math.abs(g * 100).toLocaleString('fr-FR', { maximumFractionDigits: Math.abs(g) < 0.1 ? 1 : 0 })} %`

// ---- Effects in a text (weapon passive, constellation) ----

export interface Effect {
  /** A stat to add to the final stats (prop key), or an extra multiplier. */
  key: StatKey | 'DMG' | 'RES_SHRED' | 'DEF_IGNORE' | 'ATK_FROM_HP' | 'ATK_FROM_ER'
  value: number
  /** Only on one kind of attack (« compétence élémentaire »…): counted, but flagged. */
  partial: string | null
  /** Text of the sentence, to show what was counted. */
  label: string
}

const num = (s: string): number => Number(s.replace(/\s/g, '').replace(',', '.'))
const PARTIAL =
  /(attaques? normales?|attaques? chargées?|attaques? plongeantes?|compétences? élémentaires?|déchaînements? élémentaires?|aptitudes?)/

/**
 * Damage-related effects of a text, conditions included (taken at their
 * best: all stacks, enemy hit…): what « in combat » means for comparisons.
 * Team-wide buffs for others and random effects are left out.
 */
export function combatEffects(text: string, element?: string): Effect[] {
  const plain = plainPassive(text).replace(/ /g, ' ')
  if (/aléatoire/i.test(plain)) return []
  const out: Effect[] = []
  let group: Effect[] = []
  for (const sentence of plain.split(/(?<=\.)\s+|\n+/)) {
    const t = sentence.toLowerCase()
    const stacks = /cumul[a-zà-ÿ]*\s+(?:jusqu'à\s+)?(\d+)\s+fois/.exec(t)
    if (stacks && !/(augmente|bonus|dgt)/.test(t.replace(stacks[0], ''))) {
      // « Cet effet peut être cumulé N fois »: the sentence just before.
      for (const e of group) e.value *= Number(stacks[1])
      group = []
      continue
    }
    if (/autres personnages|autres que|personnages de l'équipe autres|membres de l'équipe autres|personnage déployé autre/.test(t)) continue
    const found: Effect[] = []
    const partial = (): string | null => {
      const m = PARTIAL.exec(t)
      return m && !/tous les dgt|dgt infligés augmentent/.test(t) ? m[1] : null
    }
    const push = (key: Effect['key'], value: number, isPartial = false): void => {
      found.push({ key, value, partial: isPartial ? partial() : null, label: sentence.trim() })
    }
    let m: RegExpExecArray | null
    if ((m = /bonus d'atq (?:équivalant|égal) à ([\d,]+)\s*% (?:de ses|des) pv max/.exec(t))) push('ATK_FROM_HP', num(m[1]) / 100)
    if ((m = /atq d'une valeur équivalant à ([\d,]+)\s*% de la part de recharge d'énergie/.exec(t)))
      push('ATK_FROM_ER', num(m[1]) / 100)
    else if ((m = /(?:augmente l'atq|l'atq augmente|atq (?:est )?augmentée?) de ([\d,]+)\s*%/.exec(t))) push('ATTACK_PERCENT', num(m[1]) / 100)
    else if ((m = /augment[^.]*?\bet (?:l'|leur )atq de ([\d,]+)\s*%/.exec(t))) push('ATTACK_PERCENT', num(m[1]) / 100)
    if ((m = /(?:pv(?: max)? (?:sont )?(?:augmentés|augmentent)|augmente les pv(?: max)?) de ([\d,]+)\s*%/.exec(t))) push('HP_PERCENT', num(m[1]) / 100)
    if ((m = /(?:augmente la déf|déf (?:est )?augmentée|déf augmente) de ([\d,]+)\s*%/.exec(t))) push('DEFENSE_PERCENT', num(m[1]) / 100)
    if ((m = /taux crit[^.%]*?de ([\d,]+)\s*%/.exec(t)) && !/dgt crit[^.%]*?taux/.test(t)) push('CRITICAL', num(m[1]) / 100, true)
    if ((m = /dgt crit[^.%]*?de ([\d,]+)\s*%/.exec(t))) push('CRITICAL_HURT', num(m[1]) / 100, true)
    if ((m = /maîtrise élémentaire (?:de [^.]*?)?(?:augmente|est augmentée)? ?de ([\d,]+)\s*pts/.exec(t)) || (m = /augmente la maîtrise élémentaire de ([\d,]+)\s*pts/.exec(t)))
      push('ELEMENT_MASTERY', num(m[1]))
    if ((m = /(?:réduit|diminue|baisse) (?:la |de )?rés[^.]*?de ([\d,]+)\s*%/.exec(t)) || (m = /rés[^.]*?(?:réduite|diminuée|baisse|diminue) de ([\d,]+)\s*%/.exec(t)))
      push('RES_SHRED', num(m[1]) / 100)
    if ((m = /ignore(?:nt|r)? ([\d,]+)\s*% de (?:la )?déf/.exec(t)) || (m = /déf[^.]*?(?:réduite|diminuée) de ([\d,]+)\s*%/.exec(t)))
      push('DEF_IGNORE', num(m[1]) / 100)
    const dmgRe =
      /(?:bonus de dgt(?: élémentaires?)?(?: [a-zé]+)?|dgt infligés[^.%]*?|dgt (?:des|de l'|de la|du|d') ?[^.%]{0,60}?|(?:^|\s)les dgt)\s*(?:augmentent|augmente|augmentés?|de)\s*(?:de )?([\d,]+)\s*%/
    if ((m = dmgRe.exec(t)) && !/dgt crit/.test(m[0]) && !/réaction|astroconduction|surcharge|supraconduction|éclosion|combustion/.test(m[0]))
      push('DMG', num(m[1]) / 100, true)
    // « Bonus de DGT initial : 5 % … (cumul maximum : 25 %) »: the cap.
    if (!found.length && (m = /cumul maximum\s*:\s*([\d,]+)\s*%/.exec(t)) && /dgt/i.test(plain)) push('DMG', num(m[1]) / 100)
    void element
    out.push(...found)
    if (found.length) group = found
  }
  return out
}

/** Applies effects to final stats and extras, for damageIndex. */
export function applyEffects(
  props: Record<string, number>,
  effects: Effect[],
  element: string
): { props: Record<string, number>; extra: Extra } {
  const p = { ...props }
  const extra: Extra = {}
  const add = (id: string, v: number): void => {
    p[id] = (p[id] ?? 0) + v
  }
  const baseAtk = p['4'] ?? 0
  const baseHp = p['1'] ?? 0
  const baseDef = p['7'] ?? 0
  for (const e of effects) {
    switch (e.key) {
      case 'ATTACK_PERCENT':
        add('2001', baseAtk * e.value)
        break
      case 'HP_PERCENT':
        add('2000', baseHp * e.value)
        break
      case 'DEFENSE_PERCENT':
        add('2002', baseDef * e.value)
        break
      case 'ATK_FROM_HP':
        add('2001', (p['2000'] ?? 0) * e.value)
        break
      case 'ATK_FROM_ER':
        add('2001', Math.min(baseAtk * 0.8, Math.max(0, (p['23'] ?? 1) - 1) * e.value * baseAtk))
        break
      case 'CRITICAL':
        add('20', e.value)
        break
      case 'CRITICAL_HURT':
        add('22', e.value)
        break
      case 'ELEMENT_MASTERY':
        add('28', e.value)
        break
      case 'DMG':
        extra.dmg = (extra.dmg ?? 0) + e.value
        break
      case 'RES_SHRED':
        extra.resShred = (extra.resShred ?? 0) + e.value
        break
      case 'DEF_IGNORE':
        extra.defIgnore = (extra.defIgnore ?? 0) + e.value
        break
      default: {
        const id = PROP_OF[e.key as StatKey]
        if (id) add(id, e.value)
      }
    }
  }
  void element
  return { props: p, extra }
}

export const EFFECT_LABEL: Record<Effect['key'], string> = {
  DMG: 'DGT',
  RES_SHRED: 'RÉS ennemie',
  DEF_IGNORE: 'DÉF ennemie ignorée',
  ATK_FROM_HP: 'ATQ selon PV',
  ATK_FROM_ER: 'ATQ selon recharge'
} as Record<Effect['key'], string>

// ---- Talent levels (constellations 3 and 5) ----

export interface TalentScaling {
  name: string
  lines: { label: string; format: string; params: number[] }[]
  /** params per level, 1 to 15. */
  levels: number[][]
}

const DAMAGE_LINE = /dgt|bonus|soins|bouclier|absorption/i
const NOT_DAMAGE = /durée|recharge|énergie|endurance|consomm|nombre|intervalle|cooldown|limite/i

/**
 * Average growth of a talent's damage multipliers from level `from` to `to`
 * (e.g. 10 → 13 with a constellation): 0.18 for +18 %.
 */
export function talentGrowth(t: TalentScaling | undefined, from: number, to: number): number | null {
  if (!t || t.levels.length < to) return null
  const ratios: number[] = []
  for (const line of t.lines) {
    if (!DAMAGE_LINE.test(line.label) || NOT_DAMAGE.test(line.label) || !/P/.test(line.format)) continue
    for (const i of line.params) {
      const a = t.levels[from - 1]?.[i - 1]
      const b = t.levels[to - 1]?.[i - 1]
      if (a && b && a > 0) ratios.push(b / a)
    }
  }
  if (!ratios.length) return null
  return ratios.reduce((s, r) => s + r, 0) / ratios.length - 1
}

/** Share of a talent in the damage, from the sheet's talent priority; the three add up to 1. */
export function talentShare(build: TalentBuild | null, talent: TalentKey): number {
  if (!build) return 1 / 3
  const order = [...build.order].sort((a, b) => a.rank - b.rank)
  const ranks = [...new Set(order.map((o) => o.rank))]
  const weight = (key: TalentKey): number => {
    const r = order.find((o) => o.talent === key)?.rank
    if (r === undefined) return 0.1
    return [0.6, 0.3, 0.1][ranks.indexOf(r)] ?? 0.1
  }
  return weight(talent) / (weight('normal') + weight('skill') + weight('burst'))
}

// ---- Weapons ----

const CONVERSIONS = new Set<Effect['key']>(['ATK_FROM_HP', 'ATK_FROM_ER'])

/** Effects of a weapon passive not already in the stats (permanent ones are). */
export function weaponCombatEffects(sim: WeaponSim, refine: number, element: string): Effect[] {
  const text = sim.passive.ranks[Math.min(refine, sim.passive.ranks.length) - 1] ?? ''
  const perm = permanentBonuses(text, element)
  const left = [...perm]
  return combatEffects(text, element).filter((e) => {
    const i = left.findIndex((b) => b.key === e.key && Math.abs(b.value - e.value) < 1e-6)
    if (i >= 0) {
      left.splice(i, 1)
      return false
    }
    return true
  })
}

/**
 * Damage index of the character with `next` at `refine`: final stats with the
 * weapon swapped, then its effects in combat. The worn weapon's ATK
 * conversions (Homa, Engulfing Lightning) are already in Enka's stats.
 */
/** Effects on one kind of attack only, scaled by that attack's share of the damage. */
export function weighted(effects: Effect[], build: TalentBuild | null): Effect[] {
  return effects.map((e) => (e.partial ? { ...e, value: e.value * talentShare(build, partialTalent(e.partial)) } : e))
}

/** Which talent an effect limited to one kind of attack belongs to. */
export const partialTalent = (partial: string): TalentKey =>
  /compétence/.test(partial) ? 'skill' : /déchaînement/.test(partial) ? 'burst' : 'normal'

export function weaponDamage(
  a: ShowcaseAvatar,
  element: string,
  profile: DamageProfile,
  current: WeaponSim | null,
  next: WeaponSim,
  refine: number,
  build: TalentBuild | null
): { index: number; effects: Effect[] } {
  const own = a.weapon && next.id === a.weapon.id && refine === a.weapon.refine
  let props = own ? { ...a.props } : simulatedProps(a, element, current, next, refine)
  const effects = weaponCombatEffects(next, refine, element)
  if (!own && current && a.weapon) {
    // Take the worn weapon's conversions out of the totals.
    const worn = weaponCombatEffects(current, a.weapon.refine, element).filter((e) => CONVERSIONS.has(e.key))
    const withWorn = applyEffects(props, worn, element).props
    props = { ...props, '2001': (props['2001'] ?? 0) - ((withWorn['2001'] ?? 0) - (props['2001'] ?? 0)) }
  }
  const counted = weighted(own ? effects.filter((e) => !CONVERSIONS.has(e.key)) : effects, build)
  const applied = applyEffects(props, counted, element)
  return { index: damageIndex(applied.props, profile, applied.extra), effects }
}

/** Damage added as a share of a stat (« DGT augmentés d'une valeur équivalant à 160 % de la maîtrise élémentaire »): needs the hit's own damage, so it is not counted. */
export const hasFlatDamage = (text: string): boolean =>
  /dgt[^.]*?(?:valeur|montant) (?:équivalant|égal|équivalent) à [\d,]+\s*%/i.test(plainPassive(text))

/** A support build: its own damage says little about what it brings to the team. */
export const isSupport = (build: TalentBuild | null): boolean =>
  !!build && /support|soutien|heal|buff|shield|bouclier|battery|enabler/i.test(build.role)
