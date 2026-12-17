/**
 * Wish odds, computed exactly (no random draws) from the game's published
 * rates and the soft pity the community measured:
 *
 * - Character banner: 0,6 % per wish, +6 % per wish from the 74th, 5★ sure
 *   at 90. A 5★ is the featured one at 50 %, raised to 55 % overall by
 *   « Capture de brillance » (since 5.0); after a loss the next is sure.
 * - Weapon banner: 0,7 %, +7 % from the 63rd, sure at 80. The chosen weapon
 *   (Epitomized Path) comes at 37,5 % (75 % featured × 1 in 2); otherwise
 *   the path's point makes the next 5★ the chosen one.
 */

const MAX_COPIES = 7

export function charRate(pull: number): number {
  if (pull >= 90) return 1
  if (pull >= 74) return 0.006 + 0.06 * (pull - 73)
  return 0.006
}

export function weaponRate(pull: number): number {
  if (pull >= 80) return 1
  if (pull >= 63) return 0.007 + 0.07 * (pull - 62)
  return 0.007
}

/** Lost 50/50 in a row after which « Capture de brillance » is certain on the next one. */
export const RADIANCE_STREAK = 3
/**
 * Chance that it saves a 50/50 about to be lost, by 50/50 lost in a row.
 * HoYoverse only gives two facts (genshin.hoyoverse.com/fr/news/detail/125274):
 * 55 % overall, and certain after three losses. The steps between are the
 * players' estimate; they add up to 55,65 % overall.
 */
export const RADIANCE_RATES = [0, 0.05, 0.5, 1]
/** Chance to get the featured character on a 50/50, by 50/50 lost in a row. */
export const CHARACTER_WINS = RADIANCE_RATES.map((r) => 0.5 + 0.5 * r)
/** Chance that a 5★ weapon is one of the two featured. */
export const WEAPON_FEATURED = 0.75
export const WEAPON_WIN = 0.375

/**
 * Chance of at least k copies of the featured item after `wishes`, for
 * k = 1…7 (index k-1). `pity`: wishes since the last 5★. `guaranteed`:
 * the next 5★ is the featured one (lost 50/50, or a fate point). `wins`: the
 * chance to win when it isn't, by losses in a row (`streak` so far).
 */
function odds(
  wishes: number,
  pity: number,
  guaranteed: boolean,
  rate: (pull: number) => number,
  hard: number,
  wins: number[],
  streak: number
): number[] {
  // state[s][c][p]: copies (capped) and pity, for each run of losses s; the
  // second half of the runs holds the same ones with the next 5★ guaranteed.
  const runs = wins.length
  const last = runs - 1
  const make = (): Float64Array[][] =>
    Array.from({ length: runs * 2 }, () => Array.from({ length: MAX_COPIES + 1 }, () => new Float64Array(hard)))
  let cur = make()
  cur[Math.min(streak, last) + (guaranteed ? runs : 0)][0][Math.min(pity, hard - 1)] = 1
  for (let n = 0; n < wishes; n++) {
    const next = make()
    for (let s = 0; s < runs * 2; s++)
      for (let c = 0; c <= MAX_COPIES; c++)
        for (let p = 0; p < hard; p++) {
          const v = cur[s][c][p]
          if (!v) continue
          if (c === MAX_COPIES) {
            next[s][c][0] += v
            continue
          }
          const r = rate(p + 1)
          if (p + 1 < hard) next[s][c][p + 1] += v * (1 - r)
          const hit = v * r
          // Guaranteed: the run of losses goes on.
          if (s >= runs) next[s - runs][c + 1][0] += hit
          else {
            next[0][c + 1][0] += hit * wins[s]
            next[Math.min(s + 1, last) + runs][c][0] += hit * (1 - wins[s])
          }
        }
    cur = next
  }
  const atLeast = new Array(MAX_COPIES).fill(0)
  for (const run of cur)
    for (let c = 1; c <= MAX_COPIES; c++) {
      let sum = 0
      for (let p = 0; p < hard; p++) sum += run[c][p]
      for (let k = 1; k <= c; k++) atLeast[k - 1] += sum
    }
  return atLeast
}

export const characterOdds = (wishes: number, pity: number, guaranteed: boolean, streak = 0): number[] =>
  odds(wishes, pity, guaranteed, charRate, 90, CHARACTER_WINS, streak)

export const weaponOdds = (wishes: number, pity: number, fatePoint: boolean): number[] =>
  odds(wishes, pity, fatePoint, weaponRate, 80, [WEAPON_WIN], 0)

/** Average wishes for one featured copy from a fresh state (for costs). */
export const AVERAGE_WISHES = { character: 90, weapon: 87, fiveStar: 62 }

export const percent = (p: number): string =>
  p >= 0.995 ? '> 99 %' : p < 0.005 ? '< 1 %' : `${Math.round(p * 100)} %`
