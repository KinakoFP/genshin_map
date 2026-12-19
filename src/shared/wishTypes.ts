/** One wish, as kept by src-tauri/src/wishes.rs. */
export interface Wish {
  id: string
  /** English name. */
  name: string
  rank: number
  /** Server time, "2026-12-16 02:03:04". */
  time: string
  gacha: string
}

/** 301 character, 302 weapon, 500 chronicled, 200 standard, 100 beginners. */
export type WishBanner = '301' | '302' | '500' | '200' | '100'

export interface WishAccount {
  region: string
  updatedAt: number
  /** Oldest first. */
  wishes: Partial<Record<WishBanner, Wish[]>>
  /**
   * Stretches HoYoverse had already forgotten when imported (times of the
   * last wish kept before and the first read after): wishes may be missing.
   */
  gaps?: { banner: WishBanner; after: string; before: string }[]
}

/** A past or current banner and its featured 5★ (names without spaces or accents). */
export interface PastBanner {
  banner: '301' | '302'
  start: string
  end: string
  asiaStart?: boolean
  asiaEnd?: boolean
  featured: string[]
}

export interface WishHistory {
  /** By UID. */
  accounts: Record<string, WishAccount>
  banners: PastBanner[]
}

export type WishSource = 'game' | 'folder' | 'clipboard' | 'text'

export type WishImportEvent =
  | { state: 'start'; origin: WishSource | 'terminal' }
  | { state: 'reading'; banner: WishBanner; count: number }
  | { state: 'done'; uid: string; added: number }
  | { state: 'error'; message: string }
