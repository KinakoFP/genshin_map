import type { MapInfo, MapTilePyramid } from '../../../shared/mapTypes'

/**
 * Converts a point's in-game world coordinates (x_pos/y_pos from
 * /v3/map/point/list) into pixel coordinates on the stitched map image.
 *
 * origin is the pixel offset of the game-world's (0,0) inside the full
 * (padded) canvas described by total_size.
 */
export function gameToPixel(
  x: number,
  y: number,
  origin: [number, number]
): [number, number] {
  return [x + origin[0], y + origin[1]]
}

/**
 * L.CRS.Simple's transformation flips the vertical axis (its "lat" is
 * -pixelY), since Leaflet assumes lat grows upward like normal geographic
 * coordinates while our tile grid grows downward like an image. Every
 * position handed to Leaflet (map center, bounds, markers) must go through
 * this to land in the right spot.
 */
export function pixelToLatLng(px: number, py: number): [number, number] {
  return [-py, px]
}

export type LatLngPair = [number, number]

/** Inverse of gameToPixel + pixelToLatLng — recovers game-world x/y from a
 *  Leaflet lat/lng (e.g. the current map view center), to compare against
 *  point coordinates that are still in game-world space. */
export function latLngToGame(lat: number, lng: number, origin: [number, number]): [number, number] {
  return [lng - origin[0], -lat - origin[1]]
}

/** Converts a nation/area bounding box (game-world coords) into map LatLng corners. */
export function areaToBounds(
  area: { l_x: number; l_y: number; r_x: number; r_y: number },
  origin: [number, number]
): [LatLngPair, LatLngPair] {
  const [px1, py1] = gameToPixel(area.l_x, area.l_y, origin)
  const [px2, py2] = gameToPixel(area.r_x, area.r_y, origin)
  return [pixelToLatLng(px1, py1), pixelToLatLng(px2, py2)]
}

/** Bounding box around a set of game-world points, e.g. every instance of one material. */
export function pointsToBounds(
  points: { x_pos: number; y_pos: number }[],
  origin: [number, number]
): [LatLngPair, LatLngPair] | null {
  if (points.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x_pos < minX) minX = p.x_pos
    if (p.x_pos > maxX) maxX = p.x_pos
    if (p.y_pos < minY) minY = p.y_pos
    if (p.y_pos > maxY) maxY = p.y_pos
  }
  const [px1, py1] = gameToPixel(minX, minY, origin)
  const [px2, py2] = gameToPixel(maxX, maxY, origin)
  return [pixelToLatLng(px1, py1), pixelToLatLng(px2, py2)]
}

export interface TileGridInfo {
  tileSize: number
  cols: number
  rows: number
}

export function getTileGridInfo(detail: NonNullable<MapInfo['detail']>): TileGridInfo {
  const rows = detail.slices.length
  const cols = detail.slices[0]?.length ?? 0
  const tileSize = cols > 0 ? detail.total_size[0] / cols : 0
  return { tileSize, cols, rows }
}

/**
 * Bounds around the map's *actual* tile grid (rows/cols of real slices),
 * rather than its declared `total_size`. Small sub-maps like Enkanomiya or
 * Mer d'antan declare a padded square canvas that's mostly empty — fitting
 * the view to that leaves the real content looking tiny and off-center with
 * a lot of dead space around it. Fitting to the real slice grid instead
 * (used as the initial `bounds` on the map, see MapView) frames exactly what
 * has content, for any map size.
 */
export function getContentBounds(detail: NonNullable<MapInfo['detail']>): [LatLngPair, LatLngPair] {
  const { tileSize, cols, rows } = getTileGridInfo(detail)
  return [pixelToLatLng(0, 0), pixelToLatLng(cols * tileSize, rows * tileSize)]
}

/** The origin actually driving every on-screen position, whichever tile source is in play. */
export function getEffectiveOrigin(mapInfo: MapInfo): [number, number] {
  return mapInfo.detail_v2?.origin ?? mapInfo.detail?.origin ?? [0, 0]
}

/** Bounds around the pyramid's real content (excludes the symmetric padding margin), for the initial view fit. */
export function getPyramidContentBounds(pyramid: MapTilePyramid): [LatLngPair, LatLngPair] {
  const [px1, py1] = [pyramid.padding[0], pyramid.padding[1]]
  const [px2, py2] = [
    pyramid.padding[0] + pyramid.original_map_size[0],
    pyramid.padding[1] + pyramid.original_map_size[1]
  ]
  return [pixelToLatLng(px1, py1), pixelToLatLng(px2, py2)]
}
