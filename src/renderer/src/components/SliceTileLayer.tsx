import { useEffect } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import type { MapInfo } from '../../../shared/mapTypes'
import { getTileGridInfo, pixelToLatLng } from '../lib/coordTransform'

const SliceLayer = L.GridLayer.extend({
  createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const img = document.createElement('img')
    const opts = (
      this as unknown as {
        sliceOptions: { slices: NonNullable<MapInfo['detail']>['slices']; overrides: Record<string, string> }
      }
    ).sliceOptions
    const row = coords.z === 0 ? opts.slices[coords.y] : undefined
    // A locally-supplied tile (see tileOverrides.ts) takes priority over HoYoLAB's,
    // for grid cells where their own art is missing or stale.
    const url = opts.overrides[`${coords.y}-${coords.x}`] ?? row?.[coords.x]?.url
    img.style.width = '100%'
    img.style.height = '100%'
    if (url) {
      img.onload = () => done(undefined, img)
      img.onerror = () => done(new Error(`Failed to load tile ${url}`), img)
      img.src = url
    } else {
      // No slice at this coordinate (out-of-range grid cell): resolve immediately as blank.
      setTimeout(() => done(undefined, img), 0)
    }
    return img
  }
}) as unknown as new (options?: L.GridLayerOptions) => L.GridLayer

export function SliceTileLayer({
  detail,
  overrides = {}
}: {
  detail: NonNullable<MapInfo['detail']>
  /** Local tile overrides keyed by `"<row>-<col>"`, see tileOverrides.ts. */
  overrides?: Record<string, string>
}): null {
  const map = useMap()

  useEffect(() => {
    const { tileSize, cols, rows } = getTileGridInfo(detail)
    if (tileSize === 0) return

    const layer = new SliceLayer({
      tileSize,
      minZoom: -4,
      maxZoom: 4,
      minNativeZoom: 0,
      maxNativeZoom: 0,
      noWrap: true,
      bounds: L.latLngBounds([0, 0], pixelToLatLng(cols * tileSize, rows * tileSize))
    })
    ;(
      layer as unknown as {
        sliceOptions: { slices: NonNullable<MapInfo['detail']>['slices']; overrides: Record<string, string> }
      }
    ).sliceOptions = { slices: detail.slices, overrides }
    layer.addTo(map)

    return () => {
      map.removeLayer(layer)
    }
  }, [map, detail, overrides])

  return null
}
