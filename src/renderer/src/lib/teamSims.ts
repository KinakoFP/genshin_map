import type { TeamSims } from '../../../shared/buildTypes'

/** gcsim's name of a character: « Kaedehara Kazuha » → « kaedeharakazuha ». */
export const simName = (en: string): string => en.toLowerCase().replace(/[^a-z0-9]/g, '')

// Simulations already fetched this session, by gcsim name.
const cache = new Map<string, Promise<TeamSims>>()
export const loadSims = (name: string): Promise<TeamSims> => {
  let p = cache.get(name)
  if (!p) {
    p = window.api.getTeamSims(name)
    p.catch(() => cache.delete(name))
    cache.set(name, p)
  }
  return p
}

export interface TeamDps {
  /** Median of the simulations' mean DPS on one target. */
  dps: number
  count: number
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Team DPS from published simulations of exactly these four members, with
 * every 5★ at C0 (4★ at any constellation: most players have them high).
 * Null when no such simulation was published.
 */
export function teamDps(sims: TeamSims | null, members: { sim: string; rank: number }[]): TeamDps | null {
  if (!sims || members.length !== 4 || members.some((m) => !m.sim)) return null
  const five = new Set(members.filter((m) => m.rank >= 5).map((m) => m.sim))
  const wanted = new Set(members.map((m) => m.sim))
  const dps = sims.sims
    .filter(
      (s) =>
        s.team.length === 4 &&
        s.team.every(([name, cons]) => wanted.has(name) && (!five.has(name) || cons === 0)) &&
        new Set(s.team.map(([name]) => name)).size === 4
    )
    .map((s) => s.dps)
  return dps.length ? { dps: median(dps), count: dps.length } : null
}

/** « 76 k », « 1,2 M ». */
export const formatDps = (dps: number): string =>
  dps >= 1e6
    ? `${(dps / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`
    : `${Math.round(dps / 1000).toLocaleString('fr-FR')} k`
