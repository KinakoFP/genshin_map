import { useEffect, useSyncExternalStore } from 'react'
import { buildNameIndex, type NameIndex } from '../lib/builds'

// Character, weapon and set names (Project Amber), loaded once when a build
// is first shown: the sheet's English names then read as in the game.
let index: NameIndex | null = null
let loading = false
const listeners = new Set<() => void>()

function load(): void {
  if (index || loading) return
  loading = true
  window.api
    .getBuildNames()
    .then((names) => {
      index = buildNameIndex(names)
      listeners.forEach((l) => l())
    })
    .catch(() => {})
    .finally(() => {
      loading = false
    })
}

export function useBuildNames(): NameIndex | null {
  useEffect(load, [])
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => index
  )
}
