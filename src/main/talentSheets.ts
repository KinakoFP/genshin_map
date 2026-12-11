import Store from 'electron-store'
import type { TalentSheetsPayload } from '../shared/characterTypes'

// Raw CSV of each element tab of the community build sheet (see
// src-tauri/src/talents.rs, the Tauri twin); parsed in the renderer by
// lib/talentPriority.ts. Cached 24h, stale copy kept for offline use.
const SHEET_ID = '1gNxZ2xab1J6o1TuNVWMeLOZ7TPOqrsf3SshP5DLvKzI'
const ELEMENTS = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo']
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

const store = new Store<{ data?: TalentSheetsPayload }>({ name: 'talent-sheets' })

async function getText(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.text()
}

async function fetchSheets(): Promise<TalentSheetsPayload> {
  const html = await getText(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/htmlview`)
  const tabs = [...html.matchAll(/\{name: "([^"]+)"[^}]*?gid: "(\d+)"/g)]
    .map((m) => ({ name: m[1].trim(), gid: m[2] }))
    .filter((t) => ELEMENTS.includes(t.name.toLowerCase()))
  if (tabs.length === 0) throw new Error('onglets introuvables dans la feuille de builds')
  const csvs = await Promise.allSettled(
    tabs.map((t) => getText(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${t.gid}`))
  )
  const sheets: Record<string, string> = {}
  csvs.forEach((r, i) => {
    if (r.status === 'fulfilled') sheets[tabs[i].name] = r.value
  })
  if (Object.keys(sheets).length === 0) throw new Error('feuille de builds injoignable')
  return { fetchedAt: Date.now(), sheets }
}

export async function loadTalentSheets(forceRefresh: boolean): Promise<TalentSheetsPayload> {
  const cached = store.get('data')
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached
  try {
    const data = await fetchSheets()
    store.set('data', data)
    return data
  } catch (err) {
    if (cached) return cached
    throw err
  }
}
