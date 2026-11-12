import Store from 'electron-store'
import type { MapDataPayload, MapPoint } from '../shared/mapTypes'
import type { CharacterDataPayload } from '../shared/characterTypes'

interface CacheSchema {
  [key: string]: MapDataPayload
}

interface CollectedSchema {
  collectedPointIds: number[]
}

export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

interface WindowSchema {
  bounds: WindowBounds | null
}

export const cacheStore = new Store<CacheSchema>({ name: 'map-cache' })

export const characterStore = new Store<{ data?: CharacterDataPayload }>({ name: 'character-data' })

export const collectedStore = new Store<CollectedSchema>({
  name: 'collected-points',
  defaults: { collectedPointIds: [] }
})

export const windowStore = new Store<WindowSchema>({
  name: 'window-state',
  defaults: { bounds: null }
})

export function getCollectedIds(): Set<number> {
  return new Set(collectedStore.get('collectedPointIds'))
}

export function toggleCollected(pointId: number): number[] {
  const ids = getCollectedIds()
  if (ids.has(pointId)) ids.delete(pointId)
  else ids.add(pointId)
  const list = [...ids]
  collectedStore.set('collectedPointIds', list)
  return list
}

export function resetCollectedForLabels(labelIds: Set<number>, points: MapPoint[]): number[] {
  const ids = getCollectedIds()
  for (const point of points) {
    if (labelIds.has(point.label_id)) ids.delete(point.id)
  }
  const list = [...ids]
  collectedStore.set('collectedPointIds', list)
  return list
}
