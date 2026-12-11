import type { MapLabelNode } from '../../../shared/mapTypes'
import type { CharacterEntry } from '../data/charactersData'
import { CHARACTER_COSTS } from '../data/characterStore'
import {
  categorizeCost,
  expBetween,
  expBooksFor,
  mergeCosts,
  sumAscensionByLevel,
  sumTalent,
  type CostEntry
} from './characterCost'
import { buildEnemyIndex, findEnemyForMaterial, findSpecialtyNode } from './farmSources'
import { WORLD_BOSS_NODE_ID } from './labelTreeTransform'
import { readPersisted } from '../hooks/usePersistentState'
import { talentMultiplier, type TalentMode } from '../data/talentPriorityStore'

export interface FarmRoute {
  labelIds: number[]
  /** Specialty cap per label (1 map point = 1 item), see useRouteTour. */
  targets: Record<number, number>
  /** For display: one line per stop kind, e.g. "Pli-de-cristal ×168". */
  parts: { node: MapLabelNode; count: number | null }[]
}

/**
 * The "specialty + world boss" route for a cost list: the specialty capped at
 * the quantity needed, plus every world boss dropping one of the materials.
 * Common-material enemies are left out — every camp on the map would qualify,
 * making the tour endless.
 */
export function farmRouteFor(items: CostEntry[], labelTree: MapLabelNode[]): FarmRoute {
  const enemies = buildEnemyIndex(labelTree, [WORLD_BOSS_NODE_ID])
  const route: FarmRoute = { labelIds: [], targets: {}, parts: [] }
  for (const item of items) {
    const cat = categorizeCost(item)
    if (cat !== 'local-specialty' && cat !== 'boss-material') continue
    const capped = cat === 'local-specialty'
    const node = capped ? findSpecialtyNode(item.name, labelTree) : findEnemyForMaterial(item.name, enemies)
    if (!node) continue
    if (!route.labelIds.includes(node.id)) {
      route.labelIds.push(node.id)
      route.parts.push({ node, count: capped ? 0 : null })
    }
    if (capped) {
      route.targets[node.id] = (route.targets[node.id] ?? 0) + item.count
      const part = route.parts.find((p) => p.node.id === node.id)
      if (part) part.count = route.targets[node.id]
    }
  }
  return route
}

interface CalcLevels {
  ascendFrom: number
  ascendTo: number
  talentFrom: number
  talentTo: number
  talentMode?: TalentMode
  talentBuild?: number
}

/** Same levels the calculator shows for this character (it saves them under this key). */
export function characterLevels(character: CharacterEntry): CalcLevels {
  return (
    readPersisted<CalcLevels>(`calc:${character.name}`) ?? { ascendFrom: 1, ascendTo: 90, talentFrom: 1, talentTo: 10 }
  )
}

/** Ascension + 3 talents over the calculator's ranges, as one cost list. */
export function characterTotalCost(character: CharacterEntry, levels = characterLevels(character)): CostEntry[] {
  const record = CHARACTER_COSTS[character.name]
  if (!record) return []
  const { ascendFrom, ascendTo, talentFrom, talentTo } = levels
  const ascension =
    record.ascension && ascendTo > ascendFrom ? sumAscensionByLevel(record.ascension, ascendFrom, ascendTo) : []
  const talent =
    record.talent && talentTo > talentFrom
      ? sumTalent(record.talent, talentFrom, talentTo).map((e) => ({
          ...e,
          count: e.count * talentMultiplier(character, levels).count
        }))
      : []
  return mergeCosts(ascension, talent)
}

/**
 * What the calculator's "Total" tab shows for this character: ascension + 3
 * talents, plus the EXP books and their Mora to level through the range.
 */
export function characterFullCost(character: CharacterEntry, levels = characterLevels(character)): CostEntry[] {
  const base = characterTotalCost(character, levels)
  if (!CHARACTER_COSTS[character.name]?.ascension || levels.ascendTo <= levels.ascendFrom) return base
  const { books, mora } = expBooksFor(expBetween(levels.ascendFrom, levels.ascendTo))
  const levelMora: CostEntry = { id: 202, name: 'Mora', count: mora, rarity: null, typeText: 'Monnaie' }
  return mergeCosts(base, books, [levelMora])
}

/** Every team member's full cost, summed per material. */
export function teamFullCost(characters: CharacterEntry[]): CostEntry[] {
  return mergeCosts(...characters.map((c) => characterFullCost(c)))
}
