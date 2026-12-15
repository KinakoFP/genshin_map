import type { ConstellationData, ShowcaseAvatar } from '../../../shared/buildTypes'
import { talentLevels } from './builds'
import {
  applyEffects,
  combatEffects,
  damageIndex,
  damageProfile,
  partialTalent,
  talentGrowth,
  talentShare,
  type Effect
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
  /** Estimated change of the character's damage; null when not a damage effect. */
  total: number | null
  /** For C3/C5: growth of the raised talent's multipliers. */
  talent?: { key: TalentKey; name: string; growth: number; from: number; to: number }
  effects: Effect[]
}

/**
 * What each constellation adds to a showcase character's damage (lib/damage.ts):
 * C3/C5 from the talent's multipliers at +3 levels weighed by the talent
 * priority, the others from their damage effects, each weighed by the share
 * of the attacks it touches.
 */
export function constellationGains(
  data: ConstellationData,
  avatar: ShowcaseAvatar,
  build: TalentBuild | null,
  element: string
): ConstellationGain[] {
  const profile = damageProfile(build, element)
  const base = damageIndex(avatar.props, profile)
  const levels = talentLevels(avatar)
  return data.constellations.map((c) => {
    if (c.boost?.talent) {
      const key = c.boost.talent
      const t = data.talents[key]
      const from = Math.min(levels[key] ?? 1, 10)
      const to = Math.min(from + c.boost.levels, t?.levels.length ?? from)
      const growth = talentGrowth(t, from, to)
      if (growth === null || !t) return { total: null, effects: [] }
      return { total: growth * talentShare(build, key), talent: { key, name: t.name, growth, from, to }, effects: [] }
    }
    const effects = combatEffects(c.description, element)
    if (!effects.length || !base) return { total: null, effects }
    let total = 1
    for (const e of effects) {
      const applied = applyEffects(avatar.props, [e], element)
      const g = damageIndex(applied.props, profile, applied.extra) / base - 1
      total *= 1 + g * (e.partial ? talentShare(build, partialTalent(e.partial)) : 1)
    }
    return { total: total - 1, effects }
  })
}
