import type {
  CharacterCostRecord,
  CharacterDataPayload,
  CharacterEntry,
  CostEntry
} from '../src/shared/characterTypes'

// Pulls character, cost, material-source and talent-domain data from
// genshin-db, file by file from its GitHub repo (the npm package is ~176 MB,
// far too big to ship), so new characters/materials need no code change.
// TypeScript twin of src-tauri/src/characters.rs, run by
// scripts/snapshot-character-data.ts to refresh the offline snapshot bundled
// with the app.
const RAW = 'https://raw.githubusercontent.com/theBowja/genshin-db/main/src/data'
const API_LIST = 'https://api.github.com/repos/theBowja/genshin-db/contents/src/data/French/characters'
const API_DOMAINS = 'https://api.github.com/repos/theBowja/genshin-db/contents/src/data/French/domains'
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
  name?: string
  rarity?: number
  typeText?: string
  sources?: string[]
}
interface RawDomain {
  daysOfWeek?: string[]
  rewardPreview?: { name: string }[]
}

const WEEKDAY: Record<string, number> = {
  Dimanche: 0,
  Lundi: 1,
  Mardi: 2,
  Mercredi: 3,
  Jeudi: 4,
  Vendredi: 5,
  Samedi: 6
}

/**
 * Weekdays (0 = Sunday) each talent book can be farmed, keyed by the book's
 * French name ("Enseignement de l'Ingénuité"). Read from the talent-book
 * domains ("Domaine de la maîtrise"), so a new nation's domains need no code.
 */
async function fetchTalentBookDays(): Promise<Record<string, number[]>> {
  const listing = await getJson<{ name: string }[]>(API_DOMAINS)
  const files = listing.map((f) => f.name).filter((n) => n.startsWith('domainofmastery'))
  const out: Record<string, number[]> = {}
  await mapPool(files, async (file) => {
    const d = await getJsonOrNull<RawDomain>(`${RAW}/French/domains/${file}`)
    const days = (d?.daysOfWeek ?? []).map((day) => WEEKDAY[day]).filter((n) => n !== undefined)
    if (!days.length) return
    for (const reward of d?.rewardPreview ?? []) {
      if (reward.name.startsWith('Enseignement ')) out[reward.name] = [...new Set(days)].sort()
    }
  })
  return out
}

const slug = (englishName: string): string => englishName.toLowerCase().replace(/[^a-z0-9]/g, '')

export async function fetchCharacterData(): Promise<CharacterDataPayload> {
  const listing = await getJson<{ name: string }[]>(API_LIST)
  const files = listing.map((f) => f.name).filter((n) => n.endsWith('.json') && !SKIP_FILES.test(n))

  const [images, perFile, talentBookDays] = await Promise.all([
    getJson<Record<string, { mihoyo_icon?: string; filename_icon?: string } | undefined>>(`${RAW}/image/characters.json`),
    mapPool(files, async (file) => {
      const [fr, en, talents] = await Promise.all([
        getJson<RawCharacter>(`${RAW}/French/characters/${file}`),
        getJson<RawCharacter>(`${RAW}/English/characters/${file}`),
        getJsonOrNull<RawCharacter>(`${RAW}/French/talents/${file}`)
      ])
      return { key: file.replace(/\.json$/, ''), fr, en, talents }
    }),
    fetchTalentBookDays()
  ])

  // Material meta (rarity + typeText) lives in per-material files named after
  // the English name's slug; English and French cost lists share ids/order.
  const slugById = new Map<number, string>()
  const englishNames: Record<string, string> = {}
  const addNames = (frCosts: RawCosts | undefined, enCosts: RawCosts | undefined): void => {
    for (const [phase, list] of Object.entries(frCosts ?? {})) {
      list.forEach((m, i) => {
        const enName = enCosts?.[phase]?.[i]?.name
        if (!enName) return
        englishNames[m.name] ??= enName
        if (!slugById.has(m.id)) slugById.set(m.id, slug(enName))
      })
    }
  }
  for (const { fr, en } of perFile) addNames(fr.costs, en.costs)
  const metaById = new Map<number, { rarity: number | null; typeText: string | null }>()
  const materialSources: Record<string, string[]> = {}
  await mapPool(perFile.filter((p) => p.talents), async ({ key, talents }) => {
    // Talent costs aren't in the French character file; slugs come from English.
    const en = await getJsonOrNull<RawCharacter>(`${RAW}/English/talents/${key}.json`)
    addNames(talents?.costs, en?.costs)
  })
  await mapPool([...slugById.entries()], async ([id, s]) => {
    if (id === MORA_ID) return
    const m = await getJsonOrNull<RawMaterial>(`${RAW}/French/materials/${s}.json`)
    metaById.set(id, { rarity: m?.rarity ?? null, typeText: m?.typeText ?? null })
    if (m?.name && m.sources?.length) materialSources[m.name] = m.sources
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
  for (const { key, fr, en, talents } of perFile) {
    const ascension = phases(fr.costs, 'ascend', 1, 6)
    if (!ascension) continue // no cost data → not a usable character
    const first = ascension[0]
    // Project Amber portrait: genshin-db's mihoyo_icon links 404 for recent
    // characters and its image index lags new releases (see characters.rs).
    const file = images[key]?.filename_icon ?? `UI_AvatarIcon_${en.name.replace(/[^A-Za-z0-9]/g, '')}`
    const icon = `https://gi.yatta.moe/assets/UI/${file}.png`
    characters.push({
      name: fr.name,
      nameEn: en.name,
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
  return { fetchedAt: Date.now(), characters, costs, materialSources, talentBookDays, englishNames }
}
