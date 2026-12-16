import { RADIANCE_STREAK } from './gacha'

/**
 * Primogem forecast up to a date. Every rate is an input the player can
 * change (defaults are the usual values); monthly resets are counted on the
 * calendar: Spiral Abyss on the 16th, Imaginarium Theater and Paimon's shop
 * on the 1st. Version-bound income (events, maintenance, Battle Pass) is
 * spread per day over a 42-day version.
 */
export interface PrimoInputs {
  primos: number
  fates: number
  starglitter: number
  /** Blessing of the Welkin Moon: 90 a day. */
  welkin: boolean
  /** Gnostic Hymn: 680 primogems and 4 fates a version. */
  battlePass: boolean
  /** Spiral Abyss primogems a cycle (800 at 36 stars). */
  abyss: number
  /** Imaginarium Theater primogems a cycle. */
  theater: number
  /** Events, web events, codes: a version's estimate. */
  eventsPerVersion: number
  /** Paimon's Bargains: 5 Intertwined Fates a month for Starglitter. */
  shopFates: boolean
  /** Current pity on the character banner, and whether the next 5★ is guaranteed. */
  pity: number
  guaranteed: boolean
  /** 50/50 lost in a row: at three, « Capture de brillance » makes the next one sure. */
  lossStreak: number
  /** Of the wishes, how many go to the weapon banner. */
  weaponWishes: number
  weaponPity: number
  /** Epitomized Path point: the next 5★ weapon is the chosen one. */
  fatePoint: boolean
}

export const DEFAULT_PRIMOS: PrimoInputs = {
  primos: 0,
  fates: 0,
  starglitter: 0,
  welkin: false,
  battlePass: false,
  abyss: 800,
  theater: 800,
  eventsPerVersion: 1600,
  shopFates: true,
  pity: 0,
  guaranteed: false,
  lossStreak: 0,
  weaponWishes: 0,
  weaponPity: 0,
  fatePoint: false
}

const VERSION_DAYS = 42
/** Maintenance compensation (300) + bug fixes (300), each version. */
const MAINTENANCE = 600

export interface PrimoForecast {
  days: number
  lines: { label: string; primos: number; fates: number }[]
  totalPrimos: number
  totalFates: number
  wishes: number
  /** Wishes to be sure of the banner character from the current pity and guarantee. */
  worstCase: number
}

/** How many times day-of-month `dom` comes in (from, to]. */
function monthlyCount(from: Date, to: Date, dom: number): number {
  let n = 0
  const d = new Date(from.getFullYear(), from.getMonth(), dom, 4)
  if (d <= from) d.setMonth(d.getMonth() + 1)
  while (d <= to) {
    n++
    d.setMonth(d.getMonth() + 1)
  }
  return n
}

export function forecast(input: PrimoInputs, target: Date, now = new Date()): PrimoForecast {
  const days = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 86400000))
  const perVersion = days / VERSION_DAYS
  const lines: PrimoForecast['lines'] = [
    { label: 'Ce que tu as', primos: input.primos, fates: input.fates + Math.floor(input.starglitter / 5) },
    { label: 'Commissions journalières (60/jour)', primos: 60 * days, fates: 0 }
  ]
  if (input.welkin) lines.push({ label: 'Bénédiction de la lune (90/jour)', primos: 90 * days, fates: 0 })
  const abyss = monthlyCount(now, target, 16)
  if (abyss && input.abyss) lines.push({ label: `Abîme (${abyss} cycle${abyss > 1 ? 's' : ''})`, primos: abyss * input.abyss, fates: 0 })
  const theater = monthlyCount(now, target, 1)
  if (theater && input.theater)
    lines.push({ label: `Théâtre imaginaire (${theater} cycle${theater > 1 ? 's' : ''})`, primos: theater * input.theater, fates: 0 })
  if (theater && input.shopFates) lines.push({ label: `Boutique de Paimon (${theater} mois)`, primos: 0, fates: 5 * theater })
  lines.push({
    label: 'Événements et codes (estimation)',
    primos: Math.round(perVersion * input.eventsPerVersion),
    fates: 0
  })
  lines.push({ label: 'Compensations de maintenance', primos: Math.round(perVersion * MAINTENANCE), fates: 0 })
  if (input.battlePass)
    lines.push({ label: 'Passe de combat (Hymne gnostique)', primos: Math.round(perVersion * 680), fates: Math.floor(perVersion * 4) })
  const totalPrimos = lines.reduce((s, l) => s + l.primos, 0)
  const totalFates = lines.reduce((s, l) => s + l.fates, 0)
  const worstCase = Math.max(0, 90 - input.pity) + (input.guaranteed || input.lossStreak >= RADIANCE_STREAK ? 0 : 90)
  return { days, lines, totalPrimos, totalFates, wishes: Math.floor(totalPrimos / 160) + totalFates, worstCase }
}
