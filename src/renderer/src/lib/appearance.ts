import { readPersisted } from '../hooks/usePersistentState'

/** How the app looks, chosen in « Apparence » (tool rail) and shared by every window. */
export interface Appearance {
  theme: 'night' | 'starry' | 'parchment'
  /** Key of ACCENTS. */
  accent: string
  /** The astrolabe drawn for a second at startup. */
  splash: boolean
}

export const DEFAULT_APPEARANCE: Appearance = { theme: 'night', accent: 'champagne', splash: true }
export const APPEARANCE_KEY = 'appearance'

/** The accent colour across the app: the default champagne, or an element's. */
export const ACCENTS: { id: string; name: string; color: string }[] = [
  { id: 'champagne', name: 'Champagne', color: '#d8c7a0' },
  { id: 'anemo', name: 'Anémo', color: '#7fd9c0' },
  { id: 'geo', name: 'Géo', color: '#e6c06a' },
  { id: 'electro', name: 'Électro', color: '#b99ae6' },
  { id: 'dendro', name: 'Dendro', color: '#a8d373' },
  { id: 'hydro', name: 'Hydro', color: '#7bbcec' },
  { id: 'pyro', name: 'Pyro', color: '#ef8f6c' },
  { id: 'cryo', name: 'Cryo', color: '#9fd9e8' }
]

export const readAppearance = (): Appearance => ({ ...DEFAULT_APPEARANCE, ...readPersisted<Partial<Appearance>>(APPEARANCE_KEY) })

/** On the page root: theme.css derives every accent shade from --accent-base. */
export function applyAppearance(a: Appearance): void {
  const root = document.documentElement
  root.dataset.theme = a.theme
  const accent = ACCENTS.find((x) => x.id === a.accent) ?? ACCENTS[0]
  root.style.setProperty('--accent-base', accent.color)
}

/** At startup, before the first paint, then whenever another window changes it. */
export function initAppearance(): void {
  applyAppearance(readAppearance())
  window.addEventListener('storage', (e) => {
    if (e.key?.endsWith(APPEARANCE_KEY)) applyAppearance(readAppearance())
  })
}
