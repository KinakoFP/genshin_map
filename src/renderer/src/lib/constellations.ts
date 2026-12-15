import type { ConstellationData, ShowcaseAvatar } from '../../../shared/buildTypes'
import { talentLevels } from './builds'
import { readConstellation, type ConsEffect, type ConsStat } from './constellationEffects'
import {
  applyEffects,
  damageIndex,
  damageProfile,
  talentGrowth,
  talentShare,
  type Effect,
  type TalentScaling
} from './damage'
import type { TalentBuild, TalentKey } from './talentPriority'

// Constellations already fetched this session.
const cache = new Map<number, Promise<ConstellationData>>()
export const loadConstellations = (id: number): Promise<ConstellationData> => {
  let p = cache.get(id)
  if (!p) {
    p = window.api.getConstellations(id)
    p.catch(() => cache.delete(id))
    cache.set(id, p)
  }
  return p
}

export interface ConstellationGain {
  /** Estimated change of the character's own damage; null when nothing could be counted. */
  total: number | null
  /** For C3/C5: growth of the raised talent's multipliers. */
  talent?: { key: TalentKey; name: string; growth: number; from: number; to: number }
  effects: ConsEffect[]
  /** Also adds damage that isn't in `total` (an extra hit, a shorter cooldown…). */
  more: boolean
  team: boolean
}

/** Share of a lunar-reaction character's damage that is the reaction itself. */
const LUNAR_SHARE = 0.7
const STAT_PROP: Record<ConsStat, string> = { ATK: '2001', HP: '2000', DEF: '2002', EM: '28' }

const lineStat = (format: string): ConsStat =>
  /pv max/i.test(format) ? 'HP' : /maîtrise/i.test(format) ? 'EM' : /déf/i.test(format) ? 'DEF' : 'ATK'

/** Average damage of one hit of a talent, before bonuses: multiplier × stat. */
function averageHit(t: TalentScaling | undefined, level: number, props: Record<string, number>): number {
  const params = t?.levels[level - 1]
  if (!t || !params) return 0
  const hits: number[] = []
  for (const l of t.lines) {
    if (!/dgt|coup/i.test(l.label) || /bonus|chute|durée|recharge/i.test(l.label) || !/P/.test(l.format)) continue
    const stat = props[STAT_PROP[lineStat(l.format)]] ?? 0
    for (const i of l.params) if (params[i - 1]) hits.push(params[i - 1] * stat)
  }
  return hits.length ? hits.reduce((s, h) => s + h, 0) / hits.length : 0
}

/**
 * What each constellation adds to a showcase character's own damage, each on
 * top of the ones before it. C3/C5: the talent's multipliers at +3 levels,
 * weighed by the talent's share. The others: their effects, at the share of
 * the damage they touch and of the time they're up, for a character already
 * buffed by a team (lib/damage.ts). What can't be counted is flagged.
 */
export function constellationGains(
  data: ConstellationData,
  avatar: ShowcaseAvatar,
  build: TalentBuild | null,
  element: string
): ConstellationGain[] {
  const profile = damageProfile(build, element)
  const levels = talentLevels(avatar)
  const talents = data.talents as Partial<Record<TalentKey, TalentScaling>>
  const weigh = (on: ConsEffect['on']): number =>
    on === null ? 1 : on === 'lunar' ? LUNAR_SHARE : Math.min(1, on.reduce((s, k) => s + talentShare(build, k), 0))

  // Stats and multipliers so far, growing with each constellation.
  let props = { ...avatar.props }
  const extra = { dmg: 0, resShred: 0, defIgnore: 0 }
  return data.constellations.map((c) => {
    if (c.boost?.talent) {
      const key = c.boost.talent
      const t = data.talents[key]
      const from = Math.min(levels[key] ?? 1, 10)
      const to = Math.min(from + c.boost.levels, t?.levels.length ?? from)
      const growth = talentGrowth(t, from, to)
      if (growth === null || !t) return { total: null, effects: [], more: false, team: false }
      return {
        total: growth * talentShare(build, key),
        talent: { key, name: t.name, growth, from, to },
        effects: [],
        more: false,
        team: false
      }
    }
    const { effects, more, team } = readConstellation(c.description, talents)
    let total = 1
    let uncounted = more
    for (const e of effects) {
      const share = weigh(e.on) * e.uptime
      if (e.key === 'ELEVATION') {
        total *= 1 + e.value * share
        continue
      }
      if (e.key === 'FLAT') {
        const on = Array.isArray(e.on) ? e.on : []
        for (const k of on) {
          const hit = averageHit(talents[k], Math.min(levels[k] ?? 9, 10), props)
          const ratio = hit > 0 ? (e.value * (props[STAT_PROP[e.stat ?? 'ATK']] ?? 0)) / hit : Infinity
          // Several times the hit itself: this talent wasn't part of the damage
          // before (Furina's attacks), so its usual share says nothing.
          if (ratio > 1.5) uncounted = true
          else total *= 1 + ratio * talentShare(build, k) * e.uptime
        }
        continue
      }
      const before = damageIndex(props, profile, extra)
      if (!before) continue
      const applied =
        e.key === 'BASE_ATTACK'
          ? { props: { ...props, '2001': (props['2001'] ?? 0) + e.value * (1 + (props['6'] ?? 0)) }, extra: {} }
          : applyEffects(props, [{ key: e.key, value: e.value, partial: null, label: '' } satisfies Effect], element)
      const merged = {
        dmg: extra.dmg + (applied.extra.dmg ?? 0),
        resShred: extra.resShred + (applied.extra.resShred ?? 0),
        defIgnore: extra.defIgnore + (applied.extra.defIgnore ?? 0)
      }
      total *= 1 + (damageIndex(applied.props, profile, merged) / before - 1) * share
      // Bonuses of the same kind add up: the next ones are worth a bit less.
      if (share > 0.99) {
        props = applied.props
        Object.assign(extra, merged)
      }
    }
    return { total: effects.length && total > 1.0005 ? total - 1 : null, effects, more: uncounted, team }
  })
}
