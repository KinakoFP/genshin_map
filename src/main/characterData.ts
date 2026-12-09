import type { CharacterDataPayload } from '../shared/characterTypes'
import { fetchCharacterData } from './characterFetch'
import { characterStore } from './store'

// 24h cache around fetchCharacterData(); the renderer falls back to the
// snapshot bundled at build time when there is neither cache nor network.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

let inflight: Promise<CharacterDataPayload> | null = null

export async function loadCharacterData(forceRefresh: boolean): Promise<CharacterDataPayload> {
  const cached = characterStore.get('data')
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached
  inflight ??= fetchCharacterData()
    .then((data) => {
      characterStore.set('data', data)
      return data
    })
    .finally(() => {
      inflight = null
    })
  try {
    return await inflight
  } catch (err) {
    if (cached) return cached // stale beats nothing when offline
    throw err
  }
}
