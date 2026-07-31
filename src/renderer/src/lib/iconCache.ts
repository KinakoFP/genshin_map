import L from 'leaflet'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { FloorInfo } from './floors'

interface IconPair {
  normal: L.DivIcon
  collected: L.DivIcon
}

const cache = new Map<string, IconPair>()

function buildIcon(label: MapLabelNode | undefined, collected: boolean, floorInfo: FloorInfo | null): L.DivIcon {
  const iconUrl = label?.icon ?? ''
  const img = iconUrl ? `<img src="${iconUrl}" alt="" draggable="false" />` : ''
  const check = collected ? '<span class="marker-badge__check">✓</span>' : ''
  // Top-left corner (the collected check owns bottom-right) — only for
  // non-surface points, see lib/floors.ts for what the short badge text means.
  const floor = floorInfo?.badge ? `<span class="marker-badge__floor">${floorInfo.badge}</span>` : ''

  return L.divIcon({
    html: `<span class="marker-badge${collected ? ' marker-badge--collected' : ''}">${img}${check}${floor}</span>`,
    className: 'marker-icon-wrapper',
    iconSize: [36, 36],
    iconAnchor: [18, 18]
  })
}

/** Icons are built once per (label, floor badge, collected) combo and reused across every marker that needs them. */
export function getMarkerIcon(
  label: MapLabelNode | undefined,
  collected: boolean,
  floorInfo: FloorInfo | null = null
): L.DivIcon {
  const key = `${label?.id ?? -1}|${floorInfo?.badge ?? ''}`
  let pair = cache.get(key)
  if (!pair) {
    pair = { normal: buildIcon(label, false, floorInfo), collected: buildIcon(label, true, floorInfo) }
    cache.set(key, pair)
  }
  return collected ? pair.collected : pair.normal
}
