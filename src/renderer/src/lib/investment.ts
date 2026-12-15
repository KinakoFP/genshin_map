import type { ConstellationData, ShowcaseAvatar, WeaponSim } from '../../../shared/buildTypes'
import { artifactsToReplace, SLOT_LABEL, talentLevels } from './builds'
import { constellationGains } from './constellations'
import { applyEffects, damageIndex, damageProfile, talentGrowth, talentShare, weaponDamage } from './damage'
import { AVERAGE_WISHES } from './gacha'
import { TALENT_LABEL, type TalentBuild, type TalentKey } from './talentPriority'

/** What an upgrade costs, from cheapest to dearest. */
export type CostTier = 1 | 2 | 3 | 4
export const COST_LABEL: Record<CostTier, string> = {
  1: 'Livres et moras',
  2: 'Boss hebdo',
  3: 'Résine',
  4: 'Vœux'
}

export interface Investment {
  key: string
  title: string
  /** Estimated damage change. */
  gain: number
  tier: CostTier
  cost: string
}

const WEEKLY_FROM = 7
/** Useful rolls of a well-rolled replacement piece. */
const GOOD_PIECE_ROLLS = 7

/**
 * Upgrades of a showcase character ranked by estimated damage gained for
 * what they cost: next talent levels, next constellation, weapon refinement,
 * the build's best weapon, the weakest artifact replaced. Gains come from
 * lib/damage.ts (estimates, not real DPS).
 */
export function investments(opts: {
  avatar: ShowcaseAvatar
  build: TalentBuild
  element: string
  cons: ConstellationData | null
  current: WeaponSim | null
  best: WeaponSim | null
  rarity: number
}): Investment[] {
  const { avatar, build, element, cons, current, best, rarity } = opts
  const profile = damageProfile(build, element)
  const out: Investment[] = []

  // Talents: the next level of each talent the build ranks.
  const lv = talentLevels(avatar)
  for (const key of ['normal', 'skill', 'burst'] as TalentKey[]) {
    const level = lv[key]
    const t = cons?.talents[key]
    if (!level || level >= 10 || !t || !build.order.some((o) => o.talent === key)) continue
    const g = talentGrowth(t, level, level + 1)
    if (g === null) continue
    const gain = g * talentShare(build, key)
    const next = level + 1
    out.push({
      key: `talent-${key}`,
      title: `${TALENT_LABEL[key]} niv. ${level} → ${next}`,
      gain,
      tier: next === 10 ? 2 : next >= WEEKLY_FROM ? 2 : 1,
      cost:
        next === 10
          ? 'Livres dorés, boss hebdo et une Couronne de la sagesse'
          : next >= WEEKLY_FROM
            ? 'Livres dorés et un matériau de boss hebdo'
            : 'Livres d’aptitude et moras'
    })
  }

  // Next constellation.
  if (cons && avatar.constellation < 6) {
    const g = constellationGains(cons, avatar, build, element)[avatar.constellation]
    if (g?.total && g.total > 0.001) {
      const c = cons.constellations[avatar.constellation]
      out.push({
        key: 'constellation',
        title: `C${avatar.constellation + 1} · ${c.name}`,
        gain: g.total,
        tier: 4,
        cost:
          rarity >= 5
            ? `Un exemplaire : environ ${AVERAGE_WISHES.character} vœux en moyenne sur sa bannière`
            : 'Un exemplaire : bannières ou boutique de Paimon'
      })
    }
  }

  // Weapon: one more refinement, and the build's first weapon if not worn.
  const weapon = avatar.weapon
  if (weapon && current && weapon.refine < 5) {
    const now = weaponDamage(avatar, element, profile, current, current, weapon.refine, build).index
    const up = weaponDamage(avatar, element, profile, current, current, weapon.refine + 1, build).index
    if (now > 0 && up / now - 1 > 0.001)
      out.push({
        key: 'refine',
        title: `${current.name} R${weapon.refine} → R${weapon.refine + 1}`,
        gain: up / now - 1,
        tier: current.rank >= 5 ? 4 : 3,
        cost:
          current.rank >= 5
            ? `Une copie : environ ${AVERAGE_WISHES.weapon} vœux sur la bannière d’armes`
            : 'Une copie : bannières, boutique ou forge'
      })
  }
  if (best && current && weapon && best.id !== weapon.id) {
    const now = weaponDamage(avatar, element, profile, current, current, weapon.refine, build).index
    const other = weaponDamage(avatar, element, profile, current, best, 1, build).index
    if (now > 0 && other / now - 1 > 0.001)
      out.push({
        key: 'weapon',
        title: `${best.name} (arme conseillée)`,
        gain: other / now - 1,
        tier: best.rank >= 5 ? 4 : 3,
        cost:
          best.rank >= 5
            ? `Environ ${AVERAGE_WISHES.weapon} vœux sur sa bannière`
            : best.rank === 4
              ? 'Bannière, boutique, forge ou événement'
              : 'Facile à obtenir'
      })
  }

  // The weakest artifact replaced by a well-rolled one.
  const scores = avatar.artifacts.length >= 5 ? artifactsToReplace(avatar.artifacts, build, element) : []
  const weakest = [...scores].sort((a, b) => a.rolls - b.rolls)[0]
  if (weakest && weakest.rolls < GOOD_PIECE_ROLLS - 1) {
    const rolls = GOOD_PIECE_ROLLS - weakest.rolls
    // Useful rolls as crit (half rate, half damage) or as the scaling stat.
    const effects = profile.crit
      ? [
          { key: 'CRITICAL' as const, value: rolls * 0.5 * 0.033, partial: null, label: '' },
          { key: 'CRITICAL_HURT' as const, value: rolls * 0.5 * 0.066, partial: null, label: '' }
        ]
      : profile.scaling === 'EM'
        ? [{ key: 'ELEMENT_MASTERY' as const, value: rolls * 20, partial: null, label: '' }]
        : [
            {
              key: (profile.scaling === 'HP' ? 'HP_PERCENT' : profile.scaling === 'DEF' ? 'DEFENSE_PERCENT' : 'ATTACK_PERCENT') as
                | 'HP_PERCENT'
                | 'DEFENSE_PERCENT'
                | 'ATTACK_PERCENT',
              value: rolls * 0.0496,
              partial: null,
              label: ''
            }
          ]
    const base = damageIndex(avatar.props, profile)
    const applied = applyEffects(avatar.props, effects, element)
    const gain = base > 0 ? damageIndex(applied.props, profile, applied.extra) / base - 1 : 0
    if (gain > 0.001)
      out.push({
        key: 'artifact',
        title: `Remplacer ${SLOT_LABEL[weakest.slot].toLowerCase()} par une pièce bien roulée`,
        gain,
        tier: 3,
        cost: 'Domaine d’artéfacts : souvent plusieurs semaines de résine'
      })
  }
  // Best value first: gain per cost tier, so cheap gains rise above dear ones.
  return out.sort((a, b) => b.gain / b.tier - a.gain / a.tier)
}
