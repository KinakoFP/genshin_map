import type { MapLabelNode } from '../../../shared/mapTypes'
import { buildEnemyIndex, findEnemyForMaterial, findSpecialtyNode } from './farmSources'
import { WORLD_BOSS_NODE_ID } from './labelTreeTransform'
import type { CharacterEntry } from '../data/charactersData'
export { CHARACTER_COSTS } from '../data/characterStore'
import { CHARACTER_COSTS } from '../data/characterStore'
import { standalonePlan, weaponCost, weaponPlanFor, type WeaponPlan } from './weaponCost'

/**
 * Ascension/talent boss material label ids for this character — every
 * material in their cost table whose drop source is an enemy on the map
 * (see lib/farmSources.ts). Most characters have one (ascension) or two
 * (ascension + talent, when different bosses).
 */
function getBossLabelIds(character: CharacterEntry, enemies: Map<string, MapLabelNode>): number[] {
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
        if (material.typeText !== "Matériau d'amélioration de personnage") continue
        const node = findEnemyForMaterial(material.name, enemies)
        if (node && !ids.includes(node.id)) ids.push(node.id)
      }
    }
  }
  return ids
}

/** Local specialty + common-material-enemy + boss-material label ids we're confident about for this character. */
export function getFarmLabelIds(character: CharacterEntry, labelTree: MapLabelNode[]): number[] {
  const ids: number[] = []

  const specialtyNode = character.specialty ? findSpecialtyNode(character.specialty, labelTree) : null
  if (specialtyNode) ids.push(specialtyNode.id)

  // Bosses may have been moved under the synthetic "Boss de monde" category.
  const enemies = buildEnemyIndex(labelTree, [WORLD_BOSS_NODE_ID])
  const enemyNode = character.commonFamilyKey ? findEnemyForMaterial(character.commonFamilyKey, enemies) : null
  if (enemyNode) ids.push(enemyNode.id)

  ids.push(...getBossLabelIds(character, enemies))

  // Enemies dropping the materials of the weapon being farmed for them.
  for (const id of weaponEnemyLabelIds(weaponPlanFor(character), enemies)) if (!ids.includes(id)) ids.push(id)

  return ids
}

/** Enemies on the map dropping a weapon plan's materials (elite and common drops). */
function weaponEnemyLabelIds(plan: WeaponPlan, enemies: Map<string, MapLabelNode>): number[] {
  const ids: number[] = []
  for (const material of weaponCost(plan)) {
    if (material.typeText !== "Matériau d'amélioration de personnage et d'arme") continue
    const node = findEnemyForMaterial(material.name, enemies)
    if (node && !ids.includes(node.id)) ids.push(node.id)
  }
  return ids
}

/** Farm labels of a weapon farmed on its own. */
export function getStandaloneWeaponLabelIds(weaponName: string, labelTree: MapLabelNode[]): number[] {
  return weaponEnemyLabelIds(standalonePlan(weaponName), buildEnemyIndex(labelTree, [WORLD_BOSS_NODE_ID]))
}

/** Union of every team member's farm labels, first-seen order, with who needs each. */
export function getTeamFarmLabels(
  team: CharacterEntry[],
  labelTree: MapLabelNode[]
): { id: number; for: CharacterEntry[] }[] {
  const out: { id: number; for: CharacterEntry[] }[] = []
  for (const character of team) {
    for (const id of getFarmLabelIds(character, labelTree)) {
      const row = out.find((r) => r.id === id)
      if (row) row.for.push(character)
      else out.push({ id, for: [character] })
    }
  }
  return out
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

/**
 * Every farm spot for the team and for the weapons farmed on their own,
 * first-seen order, with the names (characters, weapons) needing each.
 */
export function getFarmTargetLabels(
  team: CharacterEntry[],
  weaponNames: string[],
  labelTree: MapLabelNode[]
): { id: number; for: string[] }[] {
  const out = getTeamFarmLabels(team, labelTree).map((r) => ({ id: r.id, for: r.for.map((c) => c.name) }))
  for (const weapon of weaponNames) {
    for (const id of getStandaloneWeaponLabelIds(weapon, labelTree)) {
      const row = out.find((r) => r.id === id)
      if (row) row.for.push(weapon)
      else out.push({ id, for: [weapon] })
    }
  }
  return out
}
