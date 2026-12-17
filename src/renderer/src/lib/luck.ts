import type { WishBanner } from '../../../shared/wishTypes'
import { CHARACTER_WINS, charRate, WEAPON_FEATURED, weaponRate } from './gacha'
import type { BannerStats } from './wishStats'

/**
 * How lucky an account was, against the game's own odds: the share of players
 * who, for as many 5★, would have spent more. Computed here, nothing is sent
 * or compared with a site's users.
 */
export interface Luck {
  /** 0…1: luckier than this share of players. */
  overall: number
  /** 5★ counted: the first known one may have started before the history. */
  fives: number
  pity: { luckier: number; mean: number; expected: number }
  /** Banners with a 50/50 (75/25 for weapons) only. */
  featured: { luckier: number; won: number; total: number; expected: number } | null
  /** Wishes saved (or lost if negative) against the average player. */
  saved: number
}

interface PityLaw {
  /** Chance that a 5★ comes exactly at wish i + 1. */
  pmf: number[]
  mean: number
  variance: number
}

function pityLaw(rate: (pull: number) => number, hard: number): PityLaw {
  const pmf: number[] = []
  let left = 1
  for (let p = 1; p <= hard; p++) {
    pmf.push(left * rate(p))
    left *= 1 - rate(p)
  }
  const mean = pmf.reduce((s, v, i) => s + v * (i + 1), 0)
  return { pmf, mean, variance: pmf.reduce((s, v, i) => s + v * (i + 1 - mean) ** 2, 0) }
}

/** Before 5.0, « Capture de brillance » didn't exist. */
const OLD_WINS = [0.5]
const WEAPON_WINS = [WEAPON_FEATURED]

const CHARACTER = pityLaw(charRate, 90)
const WEAPON = pityLaw(weaponRate, 80)

/** Above this many 5★ the sum of their pities is a bell curve, near enough. */
const EXACT = 40

/** Chance that n 5★ take more than x wishes in all; an exact tie counts half. */
function costsMore(law: PityLaw, n: number): (x: number) => number {
  if (n > EXACT) {
    const sd = Math.sqrt(n * law.variance)
    return (x) => 1 - normalCdf((x - n * law.mean) / sd)
  }
  let sum = [1]
  for (let k = 0; k < n; k++) {
    const next = new Array(sum.length + law.pmf.length).fill(0)
    sum.forEach((v, i) => v && law.pmf.forEach((q, j) => (next[i + j + 1] += v * q)))
    sum = next
  }
  return (x) => sum.reduce((s, v, i) => s + (i > x + 1e-6 ? v : Math.abs(i - x) <= 1e-6 ? v / 2 : 0), 0)
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail =
    (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) *
    t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z > 0 ? 1 - tail : tail
}

/**
 * Chance of each number of losses over these 50/50; each entry: the chances
 * to win it, by losses in a row. `start`: that count before the first one.
 */
function lossLaw(rounds: number[][], start: number): number[] {
  // at[streak][losses]
  let at: number[][] = []
  at[Math.min(start, CHARACTER_WINS.length - 1)] = [1]
  let before = rounds[0]
  for (const wins of rounds) {
    if (wins !== before) {
      // 5.0 comes out: everyone counts from zero.
      const all: number[] = []
      at.forEach((row) => row.forEach((v, losses) => (all[losses] = (all[losses] ?? 0) + v)))
      at = [all]
      before = wins
    }
    const next: number[][] = []
    const add = (streak: number, losses: number, v: number): void => {
      const row = (next[streak] ??= [])
      row[losses] = (row[losses] ?? 0) + v
    }
    at.forEach((row, streak) =>
      row.forEach((v, losses) => {
        const win = wins[Math.min(streak, wins.length - 1)]
        add(0, losses, v * win)
        add(Math.min(streak + 1, CHARACTER_WINS.length - 1), losses + 1, v * (1 - win))
      })
    )
    at = next
  }
  const out = new Array(rounds.length + 1).fill(0)
  at.forEach((row) => row.forEach((v, losses) => (out[losses] += v)))
  return out
}

/** Null while there's nothing sure to judge (and for the beginners' banner). */
export function bannerLuck(kind: WishBanner, stats: BannerStats): Luck | null {
  const known = stats.fives.filter((f) => !f.atLeast)
  if (kind === '100' || !known.length) return null
  const law = kind === '302' ? WEAPON : CHARACTER
  const n = known.length
  const spent = known.reduce((s, f) => s + f.pity, 0)
  const more = costsMore(law, n)
  const pity = { luckier: more(spent), mean: spent / n, expected: law.mean }
  const base = n * law.mean - spent

  // Oldest first.
  const fifties = stats.fives.filter((f) => f.fifty !== null).reverse()
  const rounds = fifties.map((f) => (kind === '302' ? WEAPON_WINS : f.radianceEra ? CHARACTER_WINS : OLD_WINS))
  if (!rounds.length) return { overall: pity.luckier, fives: n, pity, featured: null, saved: base }

  const losses = lossLaw(rounds, fifties[0].fifty!)
  const lost = stats.lost
  const expectedLost = losses.reduce((s, v, i) => s + v * i, 0)
  // A loss costs one more 5★: the two kinds of luck add up in wishes.
  const overall = losses.reduce((s, v, i) => s + v * more(spent + (lost - i) * law.mean), 0)
  return {
    overall,
    fives: n,
    pity,
    featured: {
      luckier: losses.reduce((s, v, i) => s + (i > lost ? v : i === lost ? v / 2 : 0), 0),
      won: stats.won,
      total: rounds.length,
      expected: rounds.length - expectedLost
    },
    saved: base + (expectedLost - lost) * law.mean
  }
}
