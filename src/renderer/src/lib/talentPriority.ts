import type { CharacterEntry } from '../../../shared/characterTypes'

/**
 * Talent priorities from the Genshin Impact Helper Team's build sheet
 * (fetched raw by the backend, see src-tauri/src/talents.rs). Each element
 * tab stacks one block per character:
 *
 *   ,NEFER,,,,,,,
 *   ,Last Updated: Version 6.3 / Luna IV,,,,,,,
 *   ,,ROLE,EQUIPMENT,,ARTIFACT STATS,,TALENT PRIORITY,ABILITY TIPS
 *   ,,"DPS ✩", …weapons…, …, …, …,"1. Skill\n2. Burst", …
 *
 * so the parser reads names, version and, per role row, column 7. Talents a
 * role doesn't list ("Normal Attack" for Nefer) are the ones not worth
 * levelling: the calculator then counts only the listed ones.
 */

export type TalentKey = 'normal' | 'skill' | 'burst'

export const TALENT_LABEL: Record<TalentKey, string> = {
  normal: 'Attaque normale',
  skill: 'Compétence',
  burst: 'Déchaînement'
}

export interface TalentRank {
  talent: TalentKey
  /** 1 = level first. Talents marked "≈" share the rank above. */
  rank: number
}

/** One line of a ranked list ("1. X", "≈ X" = tied with the line above). */
export interface RankedLine {
  rank: number
  /** ≈ in the sheet: as good as the line above. */
  tied: boolean
  text: string
  /** Ends with *: the sheet explains it in its notes. */
  footnote: boolean
  /** A plain line between the ranked ones, e.g. "Conditional (See Notes):". */
  heading?: boolean
}

export interface TalentBuild {
  role: string
  /** ✩ in the sheet: the build it recommends. */
  recommended: boolean
  order: TalentRank[]
  /** Footnotes under the priority, e.g. "*Talent levels are only needed for comfort". */
  note: string | null
  weapons: RankedLine[]
  artifacts: RankedLine[]
  /** "Sands - ATK% / Elemental Mastery" lines, as written. */
  mainStats: string[]
  substats: RankedLine[]
  /** Extra advice under the role (e.g. once Energy Recharge is met…). */
  extra: string | null
  tips: string | null
}

export interface TalentGuide {
  /** As written in the sheet, e.g. "NEFER". */
  sheetName: string
  /** Game version of the last update, e.g. "6.3". */
  version: string | null
  builds: TalentBuild[]
  /** The sheet's NOTES row: why a weapon or set is ranked where it is. */
  notes: string | null
}

/** CSV (RFC 4180: quoted fields, "" escapes, newlines inside quotes) to rows. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (c !== '\r') field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function talentOf(text: string): TalentKey | null {
  if (/normal\s*attack/i.test(text)) return 'normal'
  if (/skill/i.test(text)) return 'skill'
  if (/burst/i.test(text)) return 'burst'
  return null
}

export function parsePriority(text: string): { order: TalentRank[]; note: string | null } {
  const order: TalentRank[] = []
  const notes: string[] = []
  let rank = 0
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const numbered = /^(\d+)\.\s*(.+)$/.exec(line)
    const tied = /^≈\s*(.+)$/.exec(line)
    const talent = talentOf((numbered?.[2] ?? tied?.[1] ?? '').replace(/\(.*?\)/g, ''))
    if (talent && (numbered || tied)) {
      if (numbered) rank = Number(numbered[1])
      if (!order.some((t) => t.talent === talent)) order.push({ talent, rank: Math.max(rank, 1) })
    } else if (line.startsWith('*')) {
      notes.push(line.replace(/^\*+\s*/, ''))
    }
  }
  return { order, note: notes.length > 0 ? notes.join(' ') : null }
}

const HEADER = 'TALENT PRIORITY'

/** "1. X" / "≈ X" / ">= X" lines; other lines are kept as headings. */
export function parseRanked(text: string): RankedLine[] {
  const out: RankedLine[] = []
  let rank = 0
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const numbered = /^(\d+)\.\s*(.+)$/.exec(line)
    const tied = /^(?:≈|>=|=)\s*(.+)$/.exec(line)
    const body = (numbered?.[2] ?? tied?.[1] ?? line).trim()
    if (numbered) rank = Number(numbered[1])
    out.push({
      rank: Math.max(rank, 1),
      tied: !numbered && !!tied,
      text: body.replace(/\*+\s*$/, '').trim(),
      footnote: /\*\s*$/.test(body) || /\*\s*\(/.test(body),
      heading: !numbered && !tied ? true : undefined
    })
  }
  return out
}

/** Every character block of one element tab. */
export function parseSheet(csv: string): TalentGuide[] {
  const rows = parseCsv(csv)
  const guides: TalentGuide[] = []
  let current: TalentGuide | null = null
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    const first = (r[1] ?? '').trim()
    const isName =
      first.length > 1 &&
      first === first.toUpperCase() &&
      /[A-Z]/.test(first) &&
      first !== 'NOTES' &&
      rows.slice(i + 1, i + 5).some((n) => (n[7] ?? '').trim() === HEADER)
    if (isName) {
      current = { sheetName: first, version: null, builds: [], notes: null }
      guides.push(current)
      continue
    }
    if (!current) continue
    const version = /Last Updated:\s*Version\s*([\d.]+)/i.exec(first)
    if (version) {
      current.version = version[1]
      continue
    }
    if (first === 'NOTES') {
      current.notes = (r[2] ?? '').trim() || null
      continue
    }
    const role = (r[2] ?? '').trim()
    const priority = (r[7] ?? '').trim()
    if (role === 'ROLE' || priority === HEADER || (r[3] ?? '').trim() === 'WEAPON') continue
    const prev = current.builds[current.builds.length - 1]
    // A row with no role under a build: extra advice for it.
    if (!role) {
      const extra = [3, 4, 5, 6, 8].map((c) => (r[c] ?? '').trim()).filter(Boolean).join('\n')
      if (prev && extra) prev.extra = prev.extra ? `${prev.extra}\n${extra}` : extra
      continue
    }
    const weapons = (r[3] ?? '').trim()
    if (!priority && !weapons) continue
    // Merged cells come out empty on the next roles: same as the build above.
    const parsed = priority ? parsePriority(priority) : null
    const order = parsed && parsed.order.length > 0 ? parsed.order : (prev?.order ?? [])
    if (order.length === 0) continue
    const sets = (r[4] ?? '').trim()
    const main = (r[5] ?? '').trim()
    const subs = (r[6] ?? '').trim()
    current.builds.push({
      role: role.split('\n')[0].replace('✩', '').trim(),
      recommended: role.includes('✩'),
      order,
      note: parsed ? parsed.note : (prev?.note ?? null),
      weapons: parseRanked(weapons),
      artifacts: sets ? parseRanked(sets) : (prev?.artifacts ?? []),
      mainStats: main
        ? main
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
        : (prev?.mainStats ?? []),
      substats: subs ? parseRanked(subs) : (prev?.substats ?? []),
      extra: null,
      tips: (r[8] ?? '').trim() || null
    })
  }
  return guides.filter((g) => g.builds.length > 0)
}

/** Case, accent and punctuation-insensitive key: "Kaedehara Kazuha" = "KAEDEHARA KAZUHA". */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

export function buildGuideIndex(sheets: Record<string, string>): Map<string, TalentGuide> {
  const index = new Map<string, TalentGuide>()
  for (const csv of Object.values(sheets)) {
    for (const guide of parseSheet(csv)) {
      const key = nameKey(guide.sheetName)
      if (!index.has(key)) index.set(key, guide)
    }
  }
  return index
}

export function guideFor(index: Map<string, TalentGuide>, character: CharacterEntry): TalentGuide | null {
  for (const name of [character.nameEn, character.name]) {
    if (!name) continue
    const hit = index.get(nameKey(name))
    if (hit) return hit
  }
  return null
}

/** The build to follow: the one picked, else the one the sheet recommends, else the first. */
export function pickBuild(guide: TalentGuide, index?: number): TalentBuild {
  if (index !== undefined && guide.builds[index]) return guide.builds[index]
  return guide.builds.find((b) => b.recommended) ?? guide.builds[0]
}
