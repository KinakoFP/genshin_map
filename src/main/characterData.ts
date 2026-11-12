import type {
  CharacterCostRecord,
  CharacterDataPayload,
  CharacterEntry,
  CostEntry
} from '../shared/characterTypes'
import { characterStore } from './store'

// Runtime replacement for scripts/gen-character-costs.mjs: pulls the same
// genshin-db game data, but file by file from its GitHub repo (the npm package
// is ~176 MB, far too big to ship) so new characters/materials appear without
// rebuilding the app. Cached in electron-store; the renderer falls back to the
// JSON bundled at build time when offline.
const RAW = 'https://raw.githubusercontent.com/theBowja/genshin-db/main/src/data'
const API_LIST = 'https://api.github.com/repos/theBowja/genshin-db/contents/src/data/French/characters'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CONCURRENCY = 16

const MORA_ID = 202
const SKIP_FILES = /^manekin/ // in-game dummies, not playable characters

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': 'genshin-map-overlay' } })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return (await res.json()) as T
}

async function getJsonOrNull<T>(url: string): Promise<T | null> {
  try {
    return await getJson<T>(url)
  } catch {
    return null
  }
}

async function mapPool<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker))
  return out
}

interface RawCost {
  id: number
  name: string
  count: number
}
type RawCosts = Record<string, RawCost[]>
interface RawCharacter {
  name: string
  rarity: number
  elementText?: string
  costs?: RawCosts
}
interface RawMaterial {
  rarity?: number
  typeText?: string
}

const slug = (englishName: string): string => englishName.toLowerCase().replace(/[^a-z0-9]/g, '')

export async function fetchCharacterData(): Promise<CharacterDataPayload> {
  const listing = await getJson<{ name: string }[]>(API_LIST)
  const files = listing.map((f) => f.name).filter((n) => n.endsWith('.json') && !SKIP_FILES.test(n))

  const [images, perFile] = await Promise.all([
    getJson<Record<string, { mihoyo_icon?: string } | undefined>>(`${RAW}/image/characters.json`),
    mapPool(files, async (file) => {
      const [fr, en, talents] = await Promise.all([
        getJson<RawCharacter>(`${RAW}/French/characters/${file}`),
        getJson<RawCharacter>(`${RAW}/English/characters/${file}`),
        getJsonOrNull<RawCharacter>(`${RAW}/French/talents/${file}`)
      ])
      return { key: file.replace(/\.json$/, ''), fr, en, talents }
    })
  ])

  // Material meta (rarity + typeText) lives in per-material files named after
  // the English name's slug; English and French cost lists share ids/order.
  const slugById = new Map<number, string>()
  for (const { fr, en } of perFile) {
    for (const [phase, list] of Object.entries(fr.costs ?? {})) {
      list.forEach((m, i) => {
        const enName = en.costs?.[phase]?.[i]?.name
        if (enName && !slugById.has(m.id)) slugById.set(m.id, slug(enName))
      })
    }
  }
  const metaById = new Map<number, { rarity: number | null; typeText: string | null }>()
  await mapPool(perFile.filter((p) => p.talents), async ({ key, talents }) => {
    // Talent costs aren't in the French character file; slugs come from English.
    const en = await getJsonOrNull<RawCharacter>(`${RAW}/English/talents/${key}.json`)
    for (const [phase, list] of Object.entries(talents?.costs ?? {})) {
      list.forEach((m, i) => {
        const enName = en?.costs?.[phase]?.[i]?.name
        if (enName && !slugById.has(m.id)) slugById.set(m.id, slug(enName))
      })
    }
  })
  await mapPool([...slugById.entries()], async ([id, s]) => {
    if (id === MORA_ID) return
    const m = await getJsonOrNull<RawMaterial>(`${RAW}/French/materials/${s}.json`)
    metaById.set(id, { rarity: m?.rarity ?? null, typeText: m?.typeText ?? null })
  })
  metaById.set(MORA_ID, { rarity: null, typeText: 'Monnaie' })

  const withMeta = (list: RawCost[]): CostEntry[] =>
    list.map((m) => ({
      id: m.id,
      name: m.name,
      count: m.count,
      ...(metaById.get(m.id) ?? { rarity: null, typeText: null })
    }))
  const phases = (costs: RawCosts | undefined, prefix: string, from: number, to: number): CostEntry[][] | null => {
    if (!costs) return null
    const out: CostEntry[][] = []
    for (let n = from; n <= to; n++) {
      const list = costs[`${prefix}${n}`]
      if (!list) return null
      out.push(withMeta(list))
    }
    return out
  }

  const characters: CharacterEntry[] = []
  const costs: Record<string, CharacterCostRecord> = {}
  for (const { key, fr, talents } of perFile) {
    const ascension = phases(fr.costs, 'ascend', 1, 6)
    if (!ascension) continue // no cost data → not a usable character
    const first = ascension[0]
    const icon = images[key]?.mihoyo_icon
    if (!icon) continue
    characters.push({
      name: fr.name,
      element: fr.elementText ?? 'Aucun',
      rarity: fr.rarity,
      icon,
      specialty: first.find((m) => /^Produit d(e |')/.test(m.typeText ?? ''))?.name ?? null,
      commonFamilyKey:
        first.find((m) => m.typeText === "Matériau d'amélioration de personnage et d'arme")?.name ?? null
    })
    costs[fr.name] = { ascension, talent: phases(talents?.costs, 'lvl', 2, 10) }
  }
  characters.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  return { fetchedAt: Date.now(), characters, costs }
}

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
