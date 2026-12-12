import type { MapLabelNode, MapPoint, MapZone } from '../../../shared/mapTypes'

/**
 * Region farm helpers. HoYoLAB publishes each nation's zones only as
 * bounding boxes (MapZone), and points carry their nation (`area_id`) but no
 * zone. So a point goes to the zone whose box, or sub-zone box, holds it;
 * when several overlap, the smallest box wins (a sub-zone is more precise
 * than its neighbour's wide box); when none does (~10 % of points, at the
 * edges between boxes), to the nearest box of its own nation.
 */

interface Box {
  zoneId: number
  l: number
  r: number
  t: number
  b: number
  size: number
}

function boxOf(z: MapZone, zoneId: number): Box {
  const l = Math.min(z.l_x, z.r_x)
  const r = Math.max(z.l_x, z.r_x)
  const t = Math.min(z.l_y, z.r_y)
  const b = Math.max(z.l_y, z.r_y)
  return { zoneId, l, r, t, b, size: (r - l) * (b - t) }
}

/** Top-level zones of one nation, in HoYoLAB's order. */
export function zonesOfArea(zones: MapZone[], areaId: number): MapZone[] {
  return zones.filter((z) => z.area_id === areaId)
}

/** Point id -> top-level zone id, for every point of a nation that has zones. */
export function assignPointsToZones(points: MapPoint[], zones: MapZone[]): Map<number, number> {
  const boxesByArea = new Map<number, Box[]>()
  for (const z of zones) {
    const list = boxesByArea.get(z.area_id) ?? []
    list.push(boxOf(z, z.id), ...z.children.map((c) => boxOf(c, z.id)))
    boxesByArea.set(z.area_id, list)
  }
  const out = new Map<number, number>()
  for (const p of points) {
    const boxes = boxesByArea.get(p.area_id)
    if (!boxes) continue
    let inside: Box | null = null
    let nearest: Box | null = null
    let nearestDist = Infinity
    for (const box of boxes) {
      const dx = Math.max(box.l - p.x_pos, 0, p.x_pos - box.r)
      const dy = Math.max(box.t - p.y_pos, 0, p.y_pos - box.b)
      if (dx === 0 && dy === 0) {
        if (!inside || box.size < inside.size) inside = box
      } else if (!inside) {
        const dist = dx * dx + dy * dy
        if (dist < nearestDist) {
          nearestDist = dist
          nearest = box
        }
      }
    }
    const pick = inside ?? nearest
    if (pick) out.set(p.id, pick.zoneId)
  }
  return out
}

/** Leaf label id -> the root category it sits under. */
export function rootOfLeaves(labelTree: MapLabelNode[]): Map<number, number> {
  const out = new Map<number, number>()
  const visit = (node: MapLabelNode, rootId: number): void => {
    if (node.children.length === 0) out.set(node.id, rootId)
    node.children.forEach((c) => visit(c, rootId))
  }
  labelTree.forEach((root) => visit(root, root.id))
  return out
}

/**
 * Root categories counted by default in a region farm: what you pick up
 * once and for all (Objets spéciaux: oculi and the like, Coffre, Minerais).
 * Plants and regional specialties (Produits régionaux, Inventaire /
 * Matériaux, Bois), enemies, fishing and landmarks are left out; they can be
 * added from the panel. HoYoLAB ids, the same in every language.
 */
export const DEFAULT_REGION_ROOTS = [4, 13, 11]
