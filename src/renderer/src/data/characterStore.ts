import { useSyncExternalStore } from 'react'
import type { CharacterCostRecord, CharacterDataPayload, CharacterEntry } from '../../../shared/characterTypes'
import bundledCharacters from './characters.json'
import bundledCosts from './characterCosts.json'

// Live character data. Starts from the JSON bundled at build time (so the app
// works offline / before the first fetch), then is replaced in place by the
// fresher payload the main process pulls from genshin-db (see
// main/characterData.ts). Mutated in place so existing `CHARACTERS` /
// `CHARACTER_COSTS` imports keep working; components that render from them
// call useCharacterDataVersion() to re-render when the data swaps.
export const CHARACTERS: CharacterEntry[] = [...(bundledCharacters as CharacterEntry[])]
export const CHARACTER_COSTS: Record<string, CharacterCostRecord> = {
  ...(bundledCosts as unknown as Record<string, CharacterCostRecord>)
}

let version = 0
const listeners = new Set<() => void>()

function apply(payload: CharacterDataPayload): void {
  CHARACTERS.splice(0, CHARACTERS.length, ...payload.characters)
  for (const key of Object.keys(CHARACTER_COSTS)) delete CHARACTER_COSTS[key]
  Object.assign(CHARACTER_COSTS, payload.costs)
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
