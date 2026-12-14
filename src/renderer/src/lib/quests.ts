import type { AreaLabel, MapPoint } from '../../../shared/mapTypes'
import type { QuestDetails, QuestListItem, QuestType } from '../../../shared/questTypes'

/** "Quête du monde" points on the HoYoLAB map. */
export const QUEST_LABEL_ID = 52
export const PRIMOGEM_ID = 201

export const QUEST_TYPES: { type: QuestType; label: string; short: string }[] = [
  { type: 'aq', label: 'Quêtes d’Archon', short: 'Archon' },
  { type: 'lq', label: 'Quêtes de légende', short: 'Légende' },
  { type: 'wq', label: 'Quêtes du monde', short: 'Monde' },
  { type: 'iq', label: 'Quêtes découvertes', short: 'Découverte' },
  { type: 'eq', label: 'Quêtes d’événement', short: 'Événement' }
]
export const typeLabel = (t: QuestType): string => QUEST_TYPES.find((x) => x.type === t)?.short ?? ''

/** Game text placeholders: "{M#assis}{F#assise}" → "assis", "#Titre" → "Titre", colour tags removed. */
export function cleanText(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/\{M#([^}]*)\}\{F#[^}]*\}/g, '$1')
    .replace(/\{[A-Z_]+#?[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\\n/g, '\n')
    .replace(/^#/, '')
    .trim()
}

/** Lowercase, no accents or punctuation: for matching map notes to quests. */
export function norm(s: string): string {
  return cleanText(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Amber keeps some icon families in their own folder. */
export function itemIconUrl(icon: string): string {
  const name = icon.replace(/^(UI_AvatarIcon_.+)_Card$/, '$1')
  const folder = name.startsWith('UI_Homeworld_')
    ? 'furniture/'
    : name.startsWith('UI_NameCard')
      ? 'namecard/'
      : ''
  return `https://gi.yatta.moe/assets/UI/${folder}${name}.png`
}
export const chapterIconUrl = (icon: string): string => `https://gi.yatta.moe/assets/UI/chapter/${icon}.png`
/** The wiki's search with "go": opens the quest page itself when the name
 *  matches, its search results otherwise (names sometimes differ a little). */
export const wikiUrl = (route: string): string =>
  `https://genshin-impact.fandom.com/wiki/Special:Search?go=Go&query=${encodeURIComponent(route)}`

/** A quest as the guide shows it. */
export interface Quest extends QuestListItem {
  type: QuestType
  name: string
  /** Map points where it starts (Teyvat). */
  pointIds: number[]
  /** Region name, from its map point, its chapter, or its neighbours. */
  region: string | null
  /** True when the region is only deduced (no map point, no chapter). */
  regionGuessed: boolean
  /** Section it is listed under (act, character, region…). */
  section: string
  /** Series it belongs to ("Aranyaka", "Devoir de la sorcière"), or its own name. */
  series: string
  /** Its part number in the series (1, 2…), null when alone. */
  part: number | null
}

/**
 * Links each map quest point to a quest: its note usually quotes the quest
 * name, in French or English, or the name of one of its steps. The longest
 * matching name wins ("Mains visibles" over "Mains").
 */
export function matchQuestPoints(
  quests: QuestListItem[],
  details: QuestDetails,
  notes: Record<string, string>
): Map<number, number[]> {
  const names: { key: string; questId: number }[] = []
  for (const q of quests) {
    const add = (s: string | null | undefined): void => {
      const key = norm(s ?? '')
      if (key.length >= 8) names.push({ key, questId: q.id })
    }
    add(q.title)
    add(q.route)
    for (const s of details[q.id]?.steps ?? []) add(s.title)
  }
  names.sort((a, b) => b.key.length - a.key.length)
  const byQuest = new Map<number, number[]>()
  for (const [pointId, note] of Object.entries(notes)) {
    if (!note) continue
    const n = ` ${norm(note)} `
    const hit = names.find((x) => n.includes(` ${x.key} `))
    if (!hit) continue
    const list = byQuest.get(hit.questId) ?? []
    list.push(Number(pointId))
    byQuest.set(hit.questId, list)
  }
  return byQuest
}

/** Chapter icons that name a region (the rest are series or characters). */
const ICON_REGIONS: Record<string, string> = {
  Mengde: 'Mondstadt',
  Liyue: 'Liyue',
  Inazuma: 'Inazuma',
  Sumeru: 'Sumeru',
  Deshret: 'Sumeru',
  Fontaine: 'Fontaine',
  Natlan: 'Natlan',
  NodKrai: 'Nod-Krai',
  NodKraiTour: 'Nod-Krai',
  Snezhnaya: 'Snezhnaya'
}
/** Quests of one region are numbered together: a quest with no map point
 *  takes the region of the nearest numbered one (right 9 times out of 10),
 *  only when it is this close. */
const NEIGHBOUR_GAP = 300

/** "Devoir de la sorcière : De l'inattendu" → "Devoir de la sorcière". */
const seriesOf = (name: string): string | null => {
  const i = name.indexOf(' : ')
  return i > 3 ? name.slice(0, i) : null
}

function sectionOf(q: QuestListItem, region: string | null): string {
  const chapter = cleanText(q.chapter)
  switch (q.type) {
    case 'aq':
      return chapter.split(' - ')[0] || 'Archon'
    case 'lq':
      return cleanText(q.group) || chapter.split(' - ')[0] || 'Légende'
    case 'eq':
      return chapter.split(' - ')[0] || cleanText(q.title).split(' - ')[0] || 'Événement'
    case 'wq':
      return region ?? 'Lieu inconnu'
    default:
      return region ?? 'Divers'
  }
}

export function buildQuests(
  list: QuestListItem[],
  byQuest: Map<number, number[]>,
  points: Map<number, MapPoint>,
  areas: AreaLabel[]
): Quest[] {
  const areaName = new Map(areas.map((a) => [a.id, a.name]))
  const regionNames = new Set(areas.map((a) => a.name))
  const out: Quest[] = []
  for (const q of list) {
    if (!q.type || !cleanText(q.title)) continue
    const pointIds = byQuest.get(q.id) ?? []
    const first = pointIds.map((id) => points.get(id)).find(Boolean)
    let region = first ? (areaName.get(first.area_id) ?? null) : null
    if (!region && q.type === 'aq' && regionNames.has(cleanText(q.group))) region = cleanText(q.group)
    if (!region && q.icon) region = ICON_REGIONS[q.icon.replace('UI_ChapterIcon_', '')] ?? null
    out.push({
      ...q,
      type: q.type,
      name: cleanText(q.title),
      pointIds,
      region,
      regionGuessed: false,
      section: '',
      series: '',
      part: null
    })
  }

  // World and other quests with no region yet: nearest numbered neighbour.
  for (const type of ['wq', 'iq'] as const) {
    const known = out.filter((q) => q.type === type && q.region && !q.regionGuessed).sort((a, b) => a.id - b.id)
    if (known.length === 0) continue
    for (const q of out) {
      if (q.type !== type || q.region) continue
      let best: Quest | null = null
      for (const k of known) if (!best || Math.abs(k.id - q.id) < Math.abs(best.id - q.id)) best = k
      if (best && Math.abs(best.id - q.id) <= NEIGHBOUR_GAP) {
        q.region = best.region
        q.regionGuessed = true
      }
    }
  }

  // Still nowhere: listed by series ("Devoir de la sorcière"), or apart.
  const seriesCount = new Map<string, number>()
  for (const q of out) {
    const s = !q.region && (q.type === 'wq' || q.type === 'iq') ? seriesOf(q.name) : null
    if (s) seriesCount.set(s, (seriesCount.get(s) ?? 0) + 1)
  }
  for (const q of out) {
    const s = seriesOf(q.name)
    q.section =
      !q.region && (q.type === 'wq' || q.type === 'iq')
        ? s && (seriesCount.get(s) ?? 0) > 1
          ? s
          : q.type === 'wq'
            ? 'Autres quêtes du monde'
            : 'Divers'
        : sectionOf(q, q.region)
  }
  assignSeries(out)
  return out
}

/**
 * Series: "Aranyaka - 2" (chapter) or "Devoir de la sorcière : …" (title).
 * Parts are numbered from the chapter ("Acte 2" → 2), else in game order.
 */
function assignSeries(quests: Quest[]): void {
  for (const q of quests) {
    const chapter = cleanText(q.chapter)
    const dash = chapter.lastIndexOf(' - ')
    if (dash > 0) {
      q.series = chapter.slice(0, dash)
      const n = chapter.slice(dash + 3).match(/\d+/)
      q.part = n ? Number(n[0]) : null
    } else q.series = seriesOf(q.name) ?? q.name
  }
  const bySeries = new Map<string, Quest[]>()
  for (const q of quests) {
    const key = seriesKey(q)
    bySeries.set(key, [...(bySeries.get(key) ?? []), q])
  }
  for (const list of bySeries.values()) {
    if (list.length < 2) {
      list[0].part = null
      continue
    }
    if (list.some((q) => q.part === null)) list.sort((a, b) => a.id - b.id).forEach((q, i) => (q.part = i + 1))
  }
}

export const seriesKey = (q: Quest): string => `${q.type}:${q.series}`

/** Total of each reward item over these quests (steps not done only). */
export function sumRewards(
  quests: Quest[],
  details: QuestDetails,
  isStepDone: (stepId: number) => boolean
): Map<number, number> {
  const total = new Map<number, number>()
  for (const q of quests)
    for (const s of details[q.id]?.steps ?? []) {
      if (isStepDone(s.id)) continue
      for (const [id, count] of s.rewards) total.set(id, (total.get(id) ?? 0) + count)
    }
  return total
}
