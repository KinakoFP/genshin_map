import type { PastBanner, Wish, WishAccount, WishBanner } from '../../../shared/wishTypes'
import { RADIANCE_STREAK } from './gacha'
import { nameKey } from './talentPriority'

/**
 * How a 5★ came: `won` / `lost` the 50/50, `radiance` when won after three
 * lost in a row (the one case « Capture de brillance » is certain; the game's
 * history never names it), `sure` after a lost one, or
 * `featured` when it's the banner's but nothing says which (the first known
 * 5★, or after a banner we know nothing of).
 */
export type Outcome = 'won' | 'radiance' | 'lost' | 'sure' | 'featured'

export interface FiveStar {
  wish: Wish
  pity: number
  /** Oldest known 5★: wishes made before the history starts may be missing. */
  atLeast: boolean
  outcome: Outcome | null
  /** Since 5.0, when « Capture de brillance » came. */
  radianceEra: boolean
  /** 50/50 lost in a row before this one, when it was surely a 50/50; null otherwise. */
  fifty: number | null
}

export interface BannerStats {
  total: number
  pity5: number
  pity4: number
  /** Latest first. */
  fives: FiveStar[]
  fours: number
  /** The next 5★ is the banner's for sure; null when unknown. */
  guaranteed: boolean | null
  average: number | null
  won: number
  lost: number
  /** 50/50 lost in a row, guaranteed 5★ in between not counted. */
  streak: number
  /** False when the history starts in the middle of a run: there may be more. */
  streakKnown: boolean
  /** Featured 5★ of the banners open now, as `nameKey` writes them. */
  live: string[]
}

/** Pity at which the 5★ is certain (the beginners' banner only has 20 wishes). */
export const HARD_PITY: Record<WishBanner, number> = { '301': 90, '302': 80, '500': 90, '200': 90, '100': 20 }

/** Release of 5.0: « Capture de brillance » starts counting there. */
const RADIANCE_START = '2024-08-28'
const HOUR = 3600_000
const ASIA = 8

function serverOffset(region: string): number {
  return region === 'os_usa' ? -5 : region === 'os_euro' ? 1 : ASIA
}

/** "2026-12-16 02:03:04" as a number, whatever this computer's time zone. */
const clock = (time: string): number => Date.parse(`${time.replace(' ', 'T')}Z`)

interface Window {
  from: number
  to: number
  featured: string[]
}

/** The banners of one kind, on the account's server clock. */
function bannerWindows(banners: PastBanner[], kind: WishBanner, region: string): Window[] {
  const shift = (ASIA - serverOffset(region)) * HOUR
  return banners
    .filter((b) => b.banner === kind)
    .map((b) => ({
      from: clock(b.start) - (b.asiaStart ? shift : 0),
      to: clock(b.end) - (b.asiaEnd ? shift : 0),
      featured: b.featured
    }))
}

export function bannerStats(account: WishAccount, kind: WishBanner, banners: PastBanner[]): BannerStats {
  const wishes = account.wishes[kind] ?? []
  const windows = bannerWindows(banners, kind, account.region)
  const rateUp = kind === '301' || kind === '302'
  const now = Date.now() + serverOffset(account.region) * HOUR
  const fives: FiveStar[] = []
  let pity5 = 0
  let pity4 = 0
  let fours = 0
  let won = 0
  let lost = 0
  let guaranteed: boolean | null = null
  let streak = 0
  let streakKnown = false
  let counting = false
  for (const wish of wishes) {
    pity5++
    pity4++
    if (wish.rank === 4) {
      fours++
      pity4 = 0
    }
    if (wish.rank !== 5) continue
    let outcome: Outcome | null = null
    let fifty: number | null = null
    const radianceEra = wish.time >= RADIANCE_START
    if (radianceEra && !counting) {
      counting = true
      // The history goes back before it: the count is whole.
      streak = 0
      streakKnown = wishes[0].time < RADIANCE_START
    }
    if (rateUp) {
      const at = clock(wish.time)
      if (guaranteed === false) fifty = streak
      const live = windows.filter((w) => at >= w.from && at <= w.to)
      if (!live.length) {
        fifty = null
        guaranteed = null
        streak = 0
        streakKnown = false
      } else if (live.some((w) => w.featured.includes(nameKey(wish.name).toLowerCase()))) {
        outcome =
          guaranteed === null
            ? 'featured'
            : guaranteed
              ? 'sure'
              : kind === '301' && streak >= RADIANCE_STREAK
                ? 'radiance'
                : 'won'
        guaranteed = false
      } else {
        outcome = 'lost'
        guaranteed = true
      }
      if (outcome === 'won' || outcome === 'radiance') {
        won++
        streak = 0
        streakKnown = true
      }
      if (outcome === 'lost') {
        // A first one lost can't be counted: won, it would have been unknown.
        if (fifty !== null) lost++
        streak++
      }
    }
    fives.push({ wish, pity: pity5, atLeast: fives.length === 0, outcome, radianceEra, fifty })
    pity5 = 0
  }
  // The first one may have started before the history: left out when others are known.
  const counted = fives.length > 1 ? fives.slice(1) : fives
  return {
    total: wishes.length,
    pity5,
    pity4,
    fives: fives.reverse(),
    fours,
    guaranteed: rateUp ? guaranteed : null,
    average: counted.length ? counted.reduce((s, f) => s + f.pity, 0) / counted.length : null,
    won,
    lost,
    streak,
    streakKnown,
    live: [...new Set(windows.filter((w) => now >= w.from && now <= w.to).flatMap((w) => w.featured))].map((n) => n.toUpperCase())
  }
}

/** The account updated last. */
export function latestUid(accounts: Record<string, WishAccount>): string | null {
  return Object.keys(accounts).sort((a, b) => accounts[b].updatedAt - accounts[a].updatedAt)[0] ?? null
}
