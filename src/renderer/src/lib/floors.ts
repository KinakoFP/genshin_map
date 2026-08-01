import type { MapPoint } from '../../../shared/mapTypes'

/** Default floor key for the vast majority of points (no point_group, z_level=0). */
export const SURFACE_KEY = 'surface'

export interface FloorInfo {
  /** Stable identity for grouping — equal for two points iff they're on the same floor. */
  key: string
  /** Full text for the marker's hover title. Null for surface (no badge needed there). */
  label: string | null
  /** Short text for the on-marker corner badge. Null for surface. */
  badge: string | null
  /**
   * Numeric floor position, only when there's real vertical ambiguity to
   * resolve (a structure with 2+ known floors, or a non-zero z_level) — used
   * by the floor selector (see FloorSelector.tsx) to filter markers down to
   * one floor at a time. Null for surface and for single-floor interiors
   * ('•' badge): nothing to disambiguate there, so those always stay shown.
   */
  ordinal: number | null
}

const SURFACE_INFO: FloorInfo = { key: SURFACE_KEY, label: null, badge: null, ordinal: null }

/**
 * HoYoLAB's API has no floor *names* anywhere (checked /v3/map/info in full,
 * no metadata endpoint either) — just numeric group_id/floor_id pairs. This
 * builds, once per full point set, the sorted list of every floor_id seen
 * under each group_id, so individual points can be labeled by their ordinal
 * position ("Étage 2") rather than a meaningless raw id. Built from *all*
 * points on the map, not just currently-visible ones — a structure's true
 * floor count is a property of the structure, not of which category happens
 * to be checked right now.
 */
export function buildFloorOrdinals(points: MapPoint[]): Map<number, number[]> {
  const byGroup = new Map<number, Set<number>>()
  for (const p of points) {
    if (!p.point_group) continue
    const set = byGroup.get(p.point_group.group_id)
    if (set) set.add(p.point_group.floor_id)
    else byGroup.set(p.point_group.group_id, new Set([p.point_group.floor_id]))
  }
  const sorted = new Map<number, number[]>()
  for (const [groupId, floorIds] of byGroup) {
    sorted.set(groupId, [...floorIds].sort((a, b) => a - b))
  }
  return sorted
}

/**
 * Floor identity + display info for one point. `floorOrdinals` must come
 * from buildFloorOrdinals() over the *full* point set (see above) so the
 * "single floor vs multiple floors" distinction below is accurate.
 */
export function getFloorInfo(point: MapPoint, floorOrdinals: Map<number, number[]>): FloorInfo {
  if (point.point_group) {
    const { group_id, floor_id } = point.point_group
    const floors = floorOrdinals.get(group_id) ?? [floor_id]
    const key = `g${group_id}:${floor_id}`
    if (floors.length > 1) {
      const ordinal = floors.indexOf(floor_id) + 1
      return { key, label: `Étage ${ordinal}`, badge: String(ordinal), ordinal }
    }
    // Only one known floor for this structure — "Étage 1" would misleadingly
    // imply a 2nd exists to switch to. Still worth flagging as non-surface.
    return { key, label: 'Intérieur', badge: '•', ordinal: null }
  }
  if (point.z_level !== 0) {
    return { key: `z${point.z_level}`, label: `Niveau ${point.z_level}`, badge: String(point.z_level), ordinal: point.z_level }
  }
  return SURFACE_INFO
}

