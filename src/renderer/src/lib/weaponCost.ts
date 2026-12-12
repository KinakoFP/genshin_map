import type { CharacterEntry, CostEntry, WeaponEntry } from '../../../shared/characterTypes'
import { SIGNATURE_WEAPONS, WEAPONS, WEAPON_COSTS } from '../data/characterStore'
import { useSyncExternalStore } from 'react'
import { readPersisted, writePersisted } from '../hooks/usePersistentState'
import { mergeCosts, sumAscensionByLevel } from './characterCost'

/**
 * The weapon a team member is farmed for, saved per character under
 * `weapon:<name>`. Until the user picks one, it's the character's signature
 * weapon (when it has one), levelled 1 → max.
 */
export interface WeaponPlan {
  /** null = no weapon to farm for. */
  weapon: string | null
  from: number
  to: number
}

export const weaponPlanKey = (character: CharacterEntry): string => `weapon:${character.name}`

/** 1-2★ weapons stop at level 70. */
export function weaponMaxLevel(weapon: WeaponEntry | undefined): number {
  return weapon && weapon.rarity <= 2 ? 70 : 90
}

export function findWeapon(name: string | null | undefined): WeaponEntry | undefined {
  return name ? WEAPONS.find((w) => w.name === name) : undefined
}

export function signatureWeapon(character: CharacterEntry): WeaponEntry | undefined {
  return findWeapon(SIGNATURE_WEAPONS[character.name])
}

export function defaultWeaponPlan(character: CharacterEntry): WeaponPlan {
  const signature = signatureWeapon(character)
  return { weapon: signature?.name ?? null, from: 1, to: weaponMaxLevel(signature) }
}

export function weaponPlanFor(character: CharacterEntry): WeaponPlan {
  return savedWeaponPlan(character) ?? defaultWeaponPlan(character)
}

/** The plan the user chose, or null while the signature weapon is only proposed. */
export function savedWeaponPlan(character: CharacterEntry): WeaponPlan | null {
  return readPersisted<WeaponPlan | null>(weaponPlanKey(character)) ?? null
}

// Saved plans change from the weapon panel; the farm list follows them.
let plansVersion = 0
const listeners = new Set<() => void>()

export function saveWeaponPlan(character: CharacterEntry, plan: WeaponPlan): void {
  writePersisted(weaponPlanKey(character), plan)
  plansVersion++
  listeners.forEach((l) => l())
}

export function useWeaponPlansVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => plansVersion
  )
}

/** Ascension materials and Mora to take the weapon from `from` to `to`. */
export function weaponCost(plan: WeaponPlan): CostEntry[] {
  const phases = plan.weapon ? WEAPON_COSTS[plan.weapon] : undefined
  if (!phases || plan.to <= plan.from) return []
  return sumAscensionByLevel(phases, plan.from, plan.to)
}

/** Every team member's weapon, summed per material. */
export function teamWeaponCost(characters: CharacterEntry[]): CostEntry[] {
  return mergeCosts(...characters.map((c) => weaponCost(weaponPlanFor(c))))
}

/**
 * Weapons farmed on their own, without a character ("Farmer pour une
 * arme"): only the level range is saved, under `weaponOnly:<name>`.
 */
export const standalonePlanKey = (weaponName: string): string => `weaponOnly:${weaponName}`

export function standalonePlan(weaponName: string): WeaponPlan {
  const saved = readPersisted<{ from: number; to: number }>(standalonePlanKey(weaponName))
  const max = weaponMaxLevel(findWeapon(weaponName))
  return { weapon: weaponName, from: saved?.from ?? 1, to: Math.min(saved?.to ?? max, max) }
}

export function saveStandalonePlan(weaponName: string, from: number, to: number): void {
  writePersisted(standalonePlanKey(weaponName), { from, to })
  plansVersion++
  listeners.forEach((l) => l())
}

/** The standalone weapons' costs, summed per material. */
export function standaloneWeaponsCost(weaponNames: string[]): CostEntry[] {
  return mergeCosts(...weaponNames.map((n) => weaponCost(standalonePlan(n))))
}
