import type { MapLabelNode } from '../../../shared/mapTypes'
import { getWorldBossNames } from './farmSources'

/** Synthetic id for the injected "Boss de monde" node — negative so it can
 *  never collide with a real HoYoLAB label id. */
export const WORLD_BOSS_NODE_ID = -1

/**
 * Labels HoYoLAB published without any name (empty in every language), so
 * neither the sidebar nor material matching can use them. Identified by hand
 * from their icon, location and date. An entry is ignored as soon as HoYoLAB
 * fills in a real name.
 * - 878: the 7.2 world boss dropping Mitya's "Ancre de stabilité brisée"
 *   (genshin-db: "Butin d'Ancravague", "Dropped by Wavebinders") — a crystal
 *   fae in a sailor cap; its single point was added two days after 7.2 data.
 */
const UNNAMED_LABELS: Record<number, { name: string; name_en: string }> = {
  878: { name: 'Ancravague', name_en: 'Wavebinder' }
}

function nameUnnamedLabels(nodes: MapLabelNode[]): MapLabelNode[] {
  return nodes.map((node) => {
    const fix = !node.name.trim() ? UNNAMED_LABELS[node.id] : undefined
    const children = node.children.length ? nameUnnamedLabels(node.children) : node.children
    return fix ? { ...node, ...fix, children } : children === node.children ? node : { ...node, children }
  })
}

/**
 * HoYoLAB's "Ennemis" category lumps world bosses in with common farmable
 * enemies — nothing in the API distinguishes them; getWorldBossNames() tells
 * them apart from character boss-material drops.
 * This splits the confirmed world bosses out into a synthetic sibling
 * category, client-side only, purely for display/selection purposes. Applied
 * once wherever `labelTree` would otherwise be used, so every consumer
 * (sidebar, character farm-list matching, auto-expand) agrees on where a
 * given boss now lives.
 */
export function splitWorldBosses(rawTree: MapLabelNode[]): MapLabelNode[] {
  const labelTree = nameUnnamedLabels(rawTree)
  const bossNames = getWorldBossNames(labelTree)
  const result: MapLabelNode[] = []

  for (const node of labelTree) {
    if (node.name !== 'Ennemis' || node.children.length === 0) {
      result.push(node)
      continue
    }

    const bossChildren: MapLabelNode[] = []
    const regularChildren: MapLabelNode[] = []
    for (const child of node.children) {
      if (bossNames.has(child.name)) bossChildren.push(child)
      else regularChildren.push(child)
    }

    if (bossChildren.length === 0) {
      result.push(node)
      continue
    }

    result.push({
      ...node,
      children: regularChildren,
      point_count: regularChildren.reduce((sum, c) => sum + c.point_count, 0)
    })
    result.push({
      id: WORLD_BOSS_NODE_ID,
      name: 'Boss de monde',
      icon: node.icon,
      parent_id: node.parent_id,
      depth: node.depth,
      point_count: bossChildren.reduce((sum, c) => sum + c.point_count, 0),
      children: bossChildren.map((c) => ({ ...c, parent_id: WORLD_BOSS_NODE_ID }))
    })
  }

  return result
}
