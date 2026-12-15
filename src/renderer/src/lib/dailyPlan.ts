import type { CostEntry } from '../../../shared/characterTypes'
import {
  CHARACTER_COSTS,
  MATERIAL_SOURCES,
  TALENT_BOOK_DAYS,
  WEAPON_COSTS,
  WEAPON_MATERIAL_DAYS
} from '../data/characterStore'
import { DAY_LABELS, getTalentBook } from './domainToday'

/**
 * « Plan du jour »: what today is good for, for the characters and weapons
 * being farmed (« Farmer pour… »). All from genshin-db data already loaded:
 * domain days, talent costs and each material's sources, so new characters,
 * books and weekly bosses need no code.
 */

export interface DomainLine {
  /** Lowest-tier material, e.g. « Enseignement de la Diligence ». */
  material: CostEntry
  /** Family word for display (« Diligence »). */
  family: string
  /** For whom (characters or weapons). */
  forNames: string[]
  openToday: boolean
  /** « lundi, jeudi » (Sunday: every domain is open). */
  days: string
}

export interface WeeklyLine {
  boss: string
  materials: CostEntry[]
  forNames: string[]
}

const mondayFirst = (days: number[]): string =>
  [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_LABELS[d]).join(', ')

const familyOf = (name: string): string => name.replace(/^\S+\s+(?:de la |de l'|du |des |de |d')?/i, '')

function domainLines(
  entries: { name: string; material: CostEntry | null; days: number[] }[],
  today: number
): DomainLine[] {
  const byMaterial = new Map<string, DomainLine>()
  for (const e of entries) {
    if (!e.material) continue
    const line = byMaterial.get(e.material.name) ?? {
      material: e.material,
      family: familyOf(e.material.name),
      forNames: [],
      openToday: today === 0 || e.days.includes(today),
      days: mondayFirst(e.days)
    }
    line.forNames.push(e.name)
    byMaterial.set(e.material.name, line)
  }
  return [...byMaterial.values()].sort((a, b) => Number(b.openToday) - Number(a.openToday) || b.forNames.length - a.forNames.length)
}

/** Talent-book domains for these characters, open ones first. */
export function talentDomains(characters: string[], date = new Date()): DomainLine[] {
  return domainLines(
    characters.map((name) => {
      const book = getTalentBook(name)
      const material = book ? (CHARACTER_COSTS[name]?.talent?.[0]?.find((m) => m.name === book) ?? null) : null
      return { name, material, days: book ? (TALENT_BOOK_DAYS[book] ?? []) : [] }
    }),
    date.getDay()
  )
}

/** Weapon ascension domains for these weapons, open ones first. */
export function weaponDomains(weapons: string[], date = new Date()): DomainLine[] {
  return domainLines(
    weapons.map((name) => {
      const material = WEAPON_COSTS[name]?.[0]?.find((m) => WEAPON_MATERIAL_DAYS[m.name]) ?? null
      return { name, material, days: material ? WEAPON_MATERIAL_DAYS[material.name] : [] }
    }),
    date.getDay()
  )
}

/** « Défi de Tartaglia (Niv.70+) » → « Tartaglia ». */
const BOSS_SOURCE = /^Défi (?:de la |de l'|du |des |de |d')(.+?)(?:\s*\(.*)?$/

/** Weekly bosses whose drops these characters' talents need. */
export function weeklyBosses(characters: string[]): WeeklyLine[] {
  const byBoss = new Map<string, WeeklyLine>()
  for (const name of characters) {
    const seen = new Set<string>()
    for (const step of CHARACTER_COSTS[name]?.talent ?? [])
      for (const m of step) {
        if (m.rarity !== 5 || seen.has(m.name)) continue
        const boss = (MATERIAL_SOURCES[m.name] ?? []).map((s) => BOSS_SOURCE.exec(s)?.[1]).find(Boolean)
        if (!boss) continue
        seen.add(m.name)
        const line = byBoss.get(boss) ?? { boss, materials: [], forNames: [] }
        if (!line.materials.some((x) => x.name === m.name)) line.materials.push(m)
        if (!line.forNames.includes(name)) line.forNames.push(name)
        byBoss.set(boss, line)
      }
  }
  return [...byBoss.values()].sort((a, b) => b.forNames.length - a.forNames.length || a.boss.localeCompare(b.boss))
}

/**
 * Key of the current game week: weekly bosses reset on Monday at 04:00
 * (server time; taken as local time here, right for Europe).
 */
export function weekKey(date = new Date()): string {
  const d = new Date(date)
  d.setHours(d.getHours() - 4)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** Key of the current game day (daily reset at 04:00). */
export function dayKey(date = new Date()): string {
  const d = new Date(date)
  d.setHours(d.getHours() - 4)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}
