import type { MapLabelNode } from '../../../shared/mapTypes'
import { MATERIAL_FAMILY_TO_ENEMY } from '../data/materialToEnemy'
import { BOSS_MATERIAL_TO_ENEMY } from '../data/bossMaterialToEnemy'
import characterCostsRaw from '../data/characterCosts.json'
import type { CharacterEntry } from '../data/charactersData'

export interface CostEntry {
  name: string
  count: number
}
export interface CharacterCostRecord {
  ascension: CostEntry[][] | null
  talent: CostEntry[][] | null
}
export const CHARACTER_COSTS = characterCostsRaw as Record<string, CharacterCostRecord>

function flattenByName(nodes: MapLabelNode[]): Map<string, MapLabelNode> {
  const map = new Map<string, MapLabelNode>()
  const visit = (list: MapLabelNode[]): void => {
    for (const node of list) {
      map.set(node.name, node)
      if (node.children.length) visit(node.children)
    }
  }
  visit(nodes)
  return map
}

/**
 * Ascension/talent boss material label ids for this character — every
 * material name across their generated cost table (scripts/gen-character-costs.mjs)
 * that has a known map location (bossMaterialToEnemy.ts). Most characters
 * have one (ascension) or two (ascension + talent, when different bosses).
 */
function getBossLabelIds(character: CharacterEntry, byName: Map<string, MapLabelNode>): number[] {
  const record = CHARACTER_COSTS[character.name]
  if (!record) return []
  const ids: number[] = []
  const seenMaterials = new Set<string>()
  for (const phases of [record.ascension, record.talent]) {
    if (!phases) continue
    for (const phase of phases) {
      for (const material of phase) {
        if (seenMaterials.has(material.name)) continue
        seenMaterials.add(material.name)
        const enemyName = BOSS_MATERIAL_TO_ENEMY[material.name]
        const node = enemyName ? byName.get(enemyName) : undefined
        if (node) ids.push(node.id)
      }
    }
  }
  return ids
}

/** Local specialty + common-material-enemy + boss-material label ids we're confident about for this character. */
export function getFarmLabelIds(character: CharacterEntry, labelTree: MapLabelNode[]): number[] {
  const byName = flattenByName(labelTree)
  const ids: number[] = []

  const specialtyNode = character.specialty ? byName.get(character.specialty) : undefined
  if (specialtyNode) ids.push(specialtyNode.id)

  const enemyName = character.commonFamilyKey ? MATERIAL_FAMILY_TO_ENEMY[character.commonFamilyKey] : undefined
  const enemyNode = enemyName ? byName.get(enemyName) : undefined
  if (enemyNode) ids.push(enemyNode.id)

  ids.push(...getBossLabelIds(character, byName))

  return ids
}

/** Every ancestor id (up to a root) for a given label id, so the sidebar can auto-expand to reveal it. */
export function getAncestorIds(labelId: number, labelTree: MapLabelNode[]): number[] {
  const byId = new Map<number, MapLabelNode>()
  const visit = (list: MapLabelNode[]): void => {
    for (const node of list) {
      byId.set(node.id, node)
      if (node.children.length) visit(node.children)
    }
  }
  visit(labelTree)

  const ancestors: number[] = []
  let current = byId.get(labelId)
  while (current && current.parent_id !== 0) {
    ancestors.push(current.parent_id)
    current = byId.get(current.parent_id)
  }
  return ancestors
}
