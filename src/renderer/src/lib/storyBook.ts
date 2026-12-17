import type { QuestListItem } from '../../../shared/questTypes'
import { cleanText } from './quests'
import type { StoryLine, StoryScene } from './questStory'

/** One Archon quest (« Acte 3 ») of the book. */
export interface BookAct {
  id: number
  /** « Chapitre I, acte 3 ». */
  label: string
  /** « Acte 3 », or « Intermède, acte 2 » inside another chapter. */
  short: string
  title: string
  icon: string | null
  part: number
}

/** A chapter of the story: one nation, its colour and its tab on the edge. */
export interface BookPart {
  chapter: string
  place: string
  color: string
  acts: BookAct[]
}

/** Edge colours, by chapter icon; a nation not known yet gets the book's gold. */
const PLACE_COLOR: Record<string, string> = {
  UI_ChapterIcon_Mengde: '#8fd0b8',
  UI_ChapterIcon_Liyue: '#e0b04c',
  UI_ChapterIcon_Inazuma: '#b99adb',
  UI_ChapterIcon_Sumeru: '#a9c957',
  UI_ChapterIcon_Fontaine: '#79bfe8',
  UI_ChapterIcon_Natlan: '#ec8a5a',
  UI_ChapterIcon_NodKrai: '#b7bfe6',
  UI_ChapterIcon_Snezhnaya: '#c9e3ee'
}

const isInterlude = (chapter: string): boolean => /^interm/i.test(chapter)
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)

/**
 * The Archon quests in the order they came out: by game version, then id (a
 * few ids are out of order). Interludes stay in the chapter they follow.
 */
export function bookParts(quests: QuestListItem[]): BookPart[] {
  const parts: BookPart[] = []
  const acts = quests.filter((q) => q.type === 'aq').sort((a, b) => (a.version ?? 0) - (b.version ?? 0) || a.id - b.id)
  for (const q of acts) {
    const [chapter, act] = cleanText(q.chapter).split(' - ')
    const interlude = isInterlude(chapter)
    let part = parts[parts.length - 1]
    if (!part || (!interlude && part.chapter !== chapter)) {
      part = { chapter, place: cleanText(q.group) || chapter, color: PLACE_COLOR[q.icon ?? ''] ?? '#d8c7a0', acts: [] }
      parts.push(part)
    }
    part.acts.push({
      id: q.id,
      label: act ? `${chapter}, ${lower(act)}` : chapter,
      short: interlude && act ? `${chapter}, ${lower(act)}` : (act ?? chapter),
      title: cleanText(q.title),
      icon: q.icon,
      part: parts.length - 1
    })
  }
  return parts
}

/** A paragraph of the book; `depth`: inside the replies to a choice. */
export interface BookBlock {
  kind: 'scene' | 'intro' | 'goal' | 'note' | 'line' | 'choice'
  text: string
  who?: string
  depth: number
  /** Rest of a paragraph cut in two: no name, no indent. */
  rest?: boolean
  scene: number
}

/** Longer than this, a paragraph is cut between sentences so pages fill up. */
const LONG = 420

function cut(text: string): string[] {
  if (text.length <= LONG) return [text]
  const out: string[] = []
  let cur = ''
  for (const s of text.split(/(?<=[.!?…»]) +/)) {
    if (cur && cur.length + s.length > LONG) {
      out.push(cur)
      cur = s
    } else cur = cur ? `${cur} ${s}` : s
  }
  if (cur) out.push(cur)
  return out
}

export function bookBlocks(scenes: StoryScene[], title: string): BookBlock[] {
  const out: BookBlock[] = []
  const push = (kind: BookBlock['kind'], text: string, scene: number, depth = 0, who?: string): void =>
    cut(text).forEach((t, i) => out.push({ kind, text: t, who, depth, scene, ...(i > 0 && { rest: true }) }))
  const lines = (list: StoryLine[], scene: number, depth: number): void => {
    for (const l of list) {
      if (l.kind === 'note') push('note', l.text, scene, depth)
      else if (l.kind === 'line') push('line', l.text, scene, depth, l.who)
      else
        for (const o of l.options) {
          if (o.text) push('choice', o.text, scene, depth)
          lines(o.lines, scene, Math.min(2, depth + 1))
        }
    }
  }
  scenes.forEach((s, i) => {
    out.push({ kind: 'scene', text: s.title || title, depth: 0, scene: i })
    if (s.description) push('intro', s.description, i)
    for (const o of s.objectives) {
      if (o.title) push('goal', o.title, i)
      lines(o.lines, i, 0)
    }
  })
  return out
}

/** A page: blocks [from, to[ of its act. */
export type BookPage = [from: number, to: number]

/**
 * Fills pages from the measured height of each block. A scene opens a page
 * unless the one before ends in its first half; a title or an indication never stays alone at the bottom of one.
 */
export function paginate(blocks: BookBlock[], heights: number[], pageHeight: number): BookPage[] {
  const pages: BookPage[] = []
  let from = 0
  let used = 0
  const close = (to: number): void => {
    if (to > from) pages.push([from, to])
    from = to
    used = 0
  }
  const sticks = (i: number): boolean => ['scene', 'goal', 'choice'].includes(blocks[i].kind)
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].kind === 'scene' && used > pageHeight * 0.55) close(i)
    if (used > 0 && used + heights[i] > pageHeight) {
      let to = i
      while (to - 1 > from && sticks(to - 1)) to--
      close(to)
      for (let j = to; j < i; j++) used += heights[j]
    }
    used += heights[i]
  }
  close(blocks.length)
  return pages
}

/** Page holding a block (the last one for `Infinity`). */
export const pageOf = (pages: BookPage[], block: number): number => {
  const i = pages.findIndex(([, to]) => block < to)
  return i === -1 ? Math.max(0, pages.length - 1) : i
}

/** Where the reader stopped. `block` -1: the act's title page. Not a page number: those change with the window. */
export interface Bookmark {
  act: number
  block: number
  scene: number
  scenes: number
}
