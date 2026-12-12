import { useSyncExternalStore } from 'react'
import type {
  CharacterCostRecord,
  CharacterDataPayload,
  CharacterEntry,
  CostEntry,
  WeaponEntry
} from '../../../shared/characterTypes'
import snapshot from './characterData.json'

// Live character data. Starts from the snapshot bundled at build time (so the
// app works offline / before the first fetch; refresh it with
// `npm run snapshot:characters`), then is replaced in place by the fresher
// payload the backend pulls from genshin-db. Mutated in place so existing
// imports keep working; components that render from it call
// useCharacterDataVersion() to re-render when the data swaps.
const bundled = snapshot as unknown as CharacterDataPayload

export const CHARACTERS: CharacterEntry[] = [...bundled.characters]
export const CHARACTER_COSTS: Record<string, CharacterCostRecord> = { ...bundled.costs }
/** genshin-db "sources" per material, e.g. "Butin d'Opritchniki Fatui" — see lib/farmSources.ts. */
export const MATERIAL_SOURCES: Record<string, string[]> = { ...bundled.materialSources }
/** Weekdays (0 = Sunday) each talent book ("Enseignement de ...") can be farmed. */
export const TALENT_BOOK_DAYS: Record<string, number[]> = { ...bundled.talentBookDays }
/** English name per material, keyed by French name. */
export const ENGLISH_NAMES: Record<string, string> = { ...bundled.englishNames }
/** Weapons (see WeaponPanel.tsx); empty until the first fetch if the snapshot predates them. */
export const WEAPONS: WeaponEntry[] = [...(bundled.weapons ?? [])]
export const WEAPON_COSTS: Record<string, CostEntry[][]> = { ...bundled.weaponCosts }
export const WEAPON_MATERIAL_DAYS: Record<string, number[]> = { ...bundled.weaponMaterialDays }
export const SIGNATURE_WEAPONS: Record<string, string> = { ...bundled.signatureWeapons }

let version = 0
const listeners = new Set<() => void>()

function replaceAll<T>(target: Record<string, T>, next: Record<string, T> | undefined): void {
  if (!next) return // older cached payload without this field: keep current data
  for (const key of Object.keys(target)) delete target[key]
  Object.assign(target, next)
}

function apply(payload: CharacterDataPayload): void {
  CHARACTERS.splice(0, CHARACTERS.length, ...payload.characters)
  replaceAll(CHARACTER_COSTS, payload.costs)
  replaceAll(MATERIAL_SOURCES, payload.materialSources)
  replaceAll(TALENT_BOOK_DAYS, payload.talentBookDays)
  replaceAll(ENGLISH_NAMES, payload.englishNames)
  if (payload.weapons) WEAPONS.splice(0, WEAPONS.length, ...payload.weapons)
  replaceAll(WEAPON_COSTS, payload.weaponCosts)
  replaceAll(WEAPON_MATERIAL_DAYS, payload.weaponMaterialDays)
  replaceAll(SIGNATURE_WEAPONS, payload.signatureWeapons)
  version++
  listeners.forEach((l) => l())
}

/** Fetches fresh data in the background; on any failure the current data stays. */
export function refreshCharacterData(forceRefresh = false): Promise<void> {
  return window.api
    .getCharacterData(forceRefresh)
    .then(apply)
    .catch(() => {})
}

export function useCharacterDataVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version
  )
}
