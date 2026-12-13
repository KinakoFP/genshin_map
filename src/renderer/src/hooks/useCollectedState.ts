import { useCallback, useEffect, useState } from 'react'

export function useCollectedState(): {
  collected: Set<number>
  toggle: (pointId: number) => void
  /** Marks all these points collected (those already are left alone). */
  collectMany: (pointIds: number[]) => void
  resetLabels: (labelIds: number[], lang: string, mapId?: number) => void
} {
  const [collected, setCollected] = useState<Set<number>>(new Set())

  useEffect(() => {
    window.api.getCollected().then((ids: number[]) => setCollected(new Set(ids)))
  }, [])

  const toggle = useCallback((pointId: number) => {
    window.api.toggleCollected(pointId).then((ids: number[]) => setCollected(new Set(ids)))
  }, [])

  const collectMany = useCallback(
    (pointIds: number[]) => {
      const todo = pointIds.filter((id) => !collected.has(id))
      if (todo.length === 0) return
      // One toggle at a time: the store is a single file, keep writes ordered.
      todo
        .reduce<Promise<number[]>>((chain, id) => chain.then(() => window.api.toggleCollected(id)), Promise.resolve([]))
        .then((ids) => setCollected(new Set(ids)))
    },
    [collected]
  )

  const resetLabels = useCallback((labelIds: number[], lang: string, mapId?: number) => {
    window.api.resetLabels(labelIds, lang, mapId).then((ids: number[]) => setCollected(new Set(ids)))
  }, [])

  return { collected, toggle, collectMany, resetLabels }
}
