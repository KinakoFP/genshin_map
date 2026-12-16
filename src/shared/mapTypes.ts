/** Teyvat overview map, as returned by /v1/map/list. */
export const TEYVAT_MAP_ID = 2

export interface MapSlice {
  url: string
}

/**
 * The real, actively-maintained tile source: a standard multi-zoom 256px XYZ
 * pyramid at `map_manage/map/{mapId}/{map_version}/{col}_{row}_N{-zoom}.webp`.
 * HoYoLAB's older `detail.slices` blob (single fixed resolution, baked into
 * one JSON array) has been left stale since ~April 2024 and is missing whole
 * regions (Natlan, Nod-Krai) added after that; `detail_v2` is what the
 * official site itself actually renders from, and covers them fine.
 */
export interface MapTilePyramid {
  total_size: [number, number]
  padding: [number, number]
  origin: [number, number]
  map_version: string
  min_zoom: number
  max_zoom: number
  original_map_size: [number, number]
}

export interface MapInfo {
  id: number
  name: string
  /** Legacy single-resolution tile blob — kept only as a fallback for maps with no usable detail_v2. */
  detail?: {
    slices: MapSlice[][]
    origin: [number, number]
    padding: [number, number]
    total_size: [number, number]
  }
  detail_v2?: MapTilePyramid
}

export interface MapLabelNode {
  id: number
  name: string
  icon: string
  parent_id: number
  depth: number
  point_count: number
  children: MapLabelNode[]
  /** English label name, added by the backend (same ids in every language):
   *  fallback when French names differ between HoYoLAB and genshin-db. */
  name_en?: string
}

export interface MapPoint {
  id: number
  label_id: number
  x_pos: number
  y_pos: number
  area_id: number
  z_level: number
  point_group?: { group_id: number; floor_id: number }
}

/** A point as the backend sends it: id, label, x, y, area, level, then its group and floor if any. */
export type PointRow = [number, number, number, number, number, number, number?, number?]

export interface AreaLabel {
  id: number
  name: string
  sort: number
  l_x: number
  l_y: number
  r_x: number
  r_y: number
  /**
   * The map_id whose coordinate space l_x/l_y/r_x/r_y are defined in. The
   * area list itself is global — fetching it for any map_id returns every
   * Teyvat nation *and* every sub-map jump point (Enkanomiya, the Chasm
   * depths...) — so this field is what actually tells you which map an
   * entry belongs to, not which map_id you happened to query with.
   */
  map_id: number
}

/**
 * A named zone inside a nation ("Vallée Tombétoile", "Île de Watatsumi"):
 * HoYoLAB's place-name anchors (`/v1/map/map_anchor/list`). Only a bounding
 * box is published, no outline, and points don't carry a zone id, so the
 * region farm places each point by box (see lib/regionZones.ts).
 */
export interface MapZone {
  id: number
  name: string
  /** The nation (AreaLabel id / MapPoint.area_id) the zone belongs to. */
  area_id: number
  map_id: number
  l_x: number
  l_y: number
  r_x: number
  r_y: number
  children: MapZone[]
}

export interface MapDataPayload {
  fetchedAt: number
  mapInfo: MapInfo
  labelTree: MapLabelNode[]
  points: MapPoint[]
  areas: AreaLabel[]
  /**
   * Every playable map id HoYoLAB publishes (`/v1/map/list`: Teyvat plus
   * sub-maps like Enkanomiya or the Frostmoon), so new ones appear without a
   * code change. Missing on payloads cached before it existed; callers fall
   * back to the map ids found in `areas`.
   */
  mapIds?: number[]
  /** Zones of every nation on this map. Missing on payloads cached before it existed. */
  zones?: MapZone[]
}

/** The same on the wire, points as rows (lib/mapData.ts turns them into MapPoint). */
export type MapDataWire = Omit<MapDataPayload, 'points'> & { points: PointRow[] | MapPoint[] }

/** Community details for one point (HoYoLAB `/v1/map/point/info`), loaded on click. */
export interface PointInfo {
  id: number
  /** Player-written hint ("climb the wall behind the ruins guard"), often in English. */
  content: string
  /** Screenshot URLs, most relevant first. */
  images: string[]
  author: string
  contributors: string[]
}

/** An announcement of the official map (HoYoLAB), shown once when new. */
export interface MapNotice {
  id: number
  /** HTML, as written on HoYoLAB. */
  content: string
  /** Seconds since the epoch. */
  updateTime: number
}
