import { useEffect } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import type { MapTilePyramid } from '../../../shared/mapTypes'
import { pixelToLatLng } from '../lib/coordTransform'

const TILE_BASE = 'https://act-webstatic.hoyoverse.com/map_manage/map'

interface PyramidLayerOptions extends L.TileLayerOptions {
  mapId: number
  mapVersion: string
}

/**
 * HoYoLAB's real, current tile pyramid — a standard 256px multi-zoom XYZ
 * grid, distinct from the older single-resolution `detail.slices` blob (see
 * MapTilePyramid doc). URLs encode the zoom as `N{-zoom}` (N4 = native
 * min_zoom of -4), so a plain URL template can't express it — hence the
 * getTileUrl override.
 *
 * `detail_v2.max_zoom` (0, i.e. N0) is a lie: every N0 tile 404s, on every
 * map checked — HoYoLAB's own declared finest level was never actually
 * generated. Requesting it made the whole layer go blank past a certain
 * zoom-in. The real finest usable level is one step coarser (N1), so we
 * clamp maxNativeZoom to max_zoom - 1 and let Leaflet CSS-upscale beyond
 * that, same as it already does past max_zoom in the declared-correct case.
 */
const PyramidLayer = L.TileLayer.extend({
  getTileUrl(coords: L.Coords): string {
    const { mapId, mapVersion } = (this as unknown as { options: PyramidLayerOptions }).options
    const n = -coords.z
    return `${TILE_BASE}/${mapId}/${mapVersion}/${coords.x}_${coords.y}_N${n}.webp`
  }
}) as unknown as new (urlTemplate: string, options: PyramidLayerOptions) => L.TileLayer

export function PyramidTileLayer({
  mapId,
  pyramid
}: {
  mapId: number
  pyramid: MapTilePyramid
}): null {
  const map = useMap()

  useEffect(() => {
    const maxNativeZoom = Math.max(pyramid.min_zoom, pyramid.max_zoom - 1)
    const layer = new PyramidLayer('', {
      mapId,
      mapVersion: pyramid.map_version,
      tileSize: 256,
      minZoom: -4,
      maxZoom: 4,
      minNativeZoom: pyramid.min_zoom,
      maxNativeZoom,
      noWrap: true,
      bounds: L.latLngBounds(
        pixelToLatLng(0, 0),
        pixelToLatLng(pyramid.total_size[0], pyramid.total_size[1])
      )
    })
    layer.addTo(map)

    return () => {
      map.removeLayer(layer)
    }
  }, [map, mapId, pyramid])

  return null
}
