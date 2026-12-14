import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import type { QuestType } from '../../../shared/questTypes'

export interface QuestMarker {
  questId: number
  pointId: number
  lat: number
  lng: number
  name: string
  type: QuestType
  selected: boolean
}

/**
 * Where quests start (Quêtes tab). Kept light so the map stays readable:
 * small type-coloured pins for the quests still to do (only when "Sur la
 * carte" is on), and one larger pulsing pin, named, for the quest opened.
 */
export function QuestLayer({ markers, onOpen }: { markers: QuestMarker[]; onOpen: (questId: number) => void }): null {
  const map = useMap()
  const layerRef = useRef<L.LayerGroup | null>(null)
  const onOpenRef = useRef(onOpen)
  onOpenRef.current = onOpen

  useEffect(() => {
    const group = L.layerGroup()
    layerRef.current = group
    group.addTo(map)
    return () => {
      map.removeLayer(group)
      layerRef.current = null
    }
  }, [map])

  useEffect(() => {
    const group = layerRef.current
    if (!group) return
    group.clearLayers()
    // The opened quest last, so it sits on top.
    const sorted = [...markers].sort((a, b) => Number(a.selected) - Number(b.selected))
    for (const m of sorted) {
      const size = m.selected ? 34 : 20
      const marker = L.marker([m.lat, m.lng], {
        zIndexOffset: m.selected ? 2000 : 500,
        keyboard: false,
        icon: L.divIcon({
          className: `quest-pin quest-pin--${m.type}${m.selected ? ' is-selected' : ''}`,
          html: '<span class="quest-pin__body"><span class="quest-pin__mark">!</span></span>',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2]
        })
      })
      marker.on('click', () => onOpenRef.current(m.questId))
      marker.bindTooltip(m.name, {
        direction: 'top',
        offset: [0, -size / 2],
        className: 'quest-pin-tip',
        permanent: m.selected
      })
      marker.addTo(group)
    }
  }, [markers])

  return null
}
