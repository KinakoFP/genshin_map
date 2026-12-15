/**
 * Wish odds, computed exactly (no random draws) from the game's published
 * rates and the soft pity the community measured:
 *
 * - Character banner: 0,6 % per wish, +6 % per wish from the 74th, 5★ sure
 *   at 90. A 5★ is the featured one at 50 %, raised to about 55 % by
 *   « Lumière captivante » (since 5.0); after a loss the next is sure.
 * - Weapon banner: 0,7 %, +7 % from the 63rd, sure at 80. The chosen weapon
 *   (Epitomized Path) comes at 37,5 % (75 % featured × 1 in 2); otherwise
 *   the path's point makes the next 5★ the chosen one.
 */

const MAX_COPIES = 7

function charRate(pull: number): number {
  if (pull >= 90) return 1
  if (pull >= 74) return 0.006 + 0.06 * (pull - 73)
  return 0.006
}

function weaponRate(pull: number): number {
  if (pull >= 80) return 1
  if (pull >= 63) return 0.007 + 0.07 * (pull - 62)
  return 0.007
}

/** 50/50 with Capturing Radiance, on average. */
export const CHARACTER_WIN = 0.55
export const WEAPON_WIN = 0.375

/**
 * Chance of at least k copies of the featured item after `wishes`, for
 * k = 1…7 (index k-1). `pity`: wishes since the last 5★. `guaranteed`:
 * the next 5★ is the featured one (lost 50/50, or a fate point).
 */
function odds(
  wishes: number,
  pity: number,
  guaranteed: boolean,
  rate: (pull: number) => number,
  hard: number,
  win: number
): number[] {
  // state[g][c][p]: guaranteed flag, copies (capped), pity
  const make = (): Float64Array[][] =>
    [0, 1].map(() => Array.from({ length: MAX_COPIES + 1 }, () => new Float64Array(hard)))
  let cur = make()
  cur[guaranteed ? 1 : 0][0][Math.min(pity, hard - 1)] = 1
  for (let n = 0; n < wishes; n++) {
    const next = make()
    for (let g = 0; g < 2; g++)
      for (let c = 0; c <= MAX_COPIES; c++)
        for (let p = 0; p < hard; p++) {
          const v = cur[g][c][p]
          if (!v) continue
          if (c === MAX_COPIES) {
            next[g][c][0] += v
            continue
          }
          const r = rate(p + 1)
          if (p + 1 < hard) next[g][c][p + 1] += v * (1 - r)
          const hit = v * r
          if (g === 1) next[0][c + 1][0] += hit
          else {
            next[0][c + 1][0] += hit * win
            next[1][c][0] += hit * (1 - win)
          }
        }
    cur = next
  }
  const atLeast = new Array(MAX_COPIES).fill(0)
  for (let g = 0; g < 2; g++)
    for (let c = 1; c <= MAX_COPIES; c++) {
      let s = 0
      for (let p = 0; p < hard; p++) s += cur[g][c][p]
      for (let k = 1; k <= c; k++) atLeast[k - 1] += s
    }
  return atLeast
}

export const characterOdds = (wishes: number, pity: number, guaranteed: boolean): number[] =>
  odds(wishes, pity, guaranteed, charRate, 90, CHARACTER_WIN)

export const weaponOdds = (wishes: number, pity: number, fatePoint: boolean): number[] =>
  odds(wishes, pity, fatePoint, weaponRate, 80, WEAPON_WIN)

/** Average wishes for one featured copy from a fresh state (for costs). */
export const AVERAGE_WISHES = { character: 90, weapon: 87, fiveStar: 62 }

export const percent = (p: number): string =>
  p >= 0.995 ? '> 99 %' : p < 0.005 ? '< 1 %' : `${Math.round(p * 100)} %`
