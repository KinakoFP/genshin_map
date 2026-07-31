import { useCallback, useEffect, useState } from 'react'

export function useCollectedState(): {
  collected: Set<number>
  toggle: (pointId: number) => void
  resetLabels: (labelIds: number[], lang: string, mapId?: number) => void
} {
  const [collected, setCollected] = useState<Set<number>>(new Set())

  useEffect(() => {
    window.api.getCollected().then((ids: number[]) => setCollected(new Set(ids)))
  }, [])

  const toggle = useCallback((pointId: number) => {
    window.api.toggleCollected(pointId).then((ids: number[]) => setCollected(new Set(ids)))
  }, [])

  const resetLabels = useCallback((labelIds: number[], lang: string, mapId?: number) => {
    window.api.resetLabels(labelIds, lang, mapId).then((ids: number[]) => setCollected(new Set(ids)))
  }, [])

  return { collected, toggle, resetLabels }
}
