import { useSyncExternalStore } from 'react'
import type { CharacterEntry } from '../../../shared/characterTypes'
import { buildGuideIndex, guideFor, nameKey, pickBuild, type TalentBuild, type TalentGuide } from '../lib/talentPriority'

// Talent priorities from the community build sheet, loaded once in the
// background (see lib/talentPriority.ts). Empty until then, or when offline
// with no cache: the calculator then counts all three talents, as before.
let index = new Map<string, TalentGuide>()
let version = 0
const listeners = new Set<() => void>()

export function refreshTalentGuides(forceRefresh = false): Promise<void> {
  return window.api
    .getTalentSheets(forceRefresh)
    .then((payload) => {
      index = buildGuideIndex(payload.sheets)
      version++
      listeners.forEach((l) => l())
    })
    .catch(() => {})
}

export function useTalentGuidesVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version
  )
}

export function talentGuideFor(character: CharacterEntry): TalentGuide | null {
  return guideFor(index, character)
}

/** By English name (a showcase character, see BuildGuide). */
export function talentGuideByName(name: string): TalentGuide | null {
  return index.get(nameKey(name)) ?? null
}

export type TalentMode = 'priority' | 'all'

/**
 * How many talents the calculator levels: the ones the guide lists when
 * following it (2 for Nefer: Skill and Burst), else all three.
 */
export function talentMultiplier(
  character: CharacterEntry,
  levels: { talentMode?: TalentMode; talentBuild?: number }
): { count: number; build: TalentBuild | null } {
  const guide = talentGuideFor(character)
  if (!guide || levels.talentMode === 'all') return { count: 3, build: null }
  const build = pickBuild(guide, levels.talentBuild)
  return { count: Math.min(3, Math.max(1, build.order.length)), build }
}
