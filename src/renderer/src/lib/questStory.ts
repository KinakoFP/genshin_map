import { cleanText } from './quests'

/** One dialogue node as Project Amber writes it: several `text` = the player's choices. */
interface RawNode {
  role?: string | null
  isBlackScreen?: boolean
  text?: { text?: string | null; next?: number | string | null }[]
}
interface RawTask {
  initDialog?: number | string | null
  items?: Record<string, RawNode> | null
}
interface RawObjective {
  title?: string | null
  taskData?: RawTask[] | null
}
export interface RawStep {
  id: number
  info?: { title?: string | null; description?: string | null }
  story?: Record<string, RawObjective> | null
}

export type StoryLine =
  | { kind: 'line'; who: string; text: string }
  /** Narration on a black screen, or words without a speaker. */
  | { kind: 'note'; text: string }
  | { kind: 'choice'; options: { text: string; lines: StoryLine[] }[] }

export interface StoryScene {
  id: number
  title: string
  description: string
  objectives: { title: string; lines: StoryLine[] }[]
  /** Lines of dialogue, choices included. */
  count: number
}

/** Dialogue text; the player's own name isn't known here. */
const say = (s: string | null | undefined): string => cleanText((s ?? '').replace(/\{NICKNAME\}/g, 'Voyageur').replace(/\{NON_BREAK_SPACE\}/g, '\u00a0'))

/** A conversation in reading order: each choice with its own replies, then what follows for all of them. */
export function readTask(task: RawTask): StoryLine[] {
  const items = task.items ?? {}
  const seen = new Set<string>()
  const key = (id: number | string | null | undefined): string | null => (id != null && items[String(id)] ? String(id) : null)

  const reach = (from: string | null): string[] => {
    const out = from ? [from] : []
    const known = new Set(out)
    for (let i = 0; i < out.length; i++)
      for (const t of items[out[i]].text ?? []) {
        const n = key(t.next)
        if (n && !known.has(n)) {
          known.add(n)
          out.push(n)
        }
      }
    return out
  }

  const walk = (from: string | null, stops: Set<string>): StoryLine[] => {
    const out: StoryLine[] = []
    let id = from
    while (id && !seen.has(id) && !stops.has(id)) {
      seen.add(id)
      const node: RawNode = items[id]
      const who = say(node.role)
      const texts = node.text ?? []
      if (texts.length <= 1) {
        const text = say(texts[0]?.text)
        const last = out[out.length - 1]
        // A single "choice" is written twice: as the choice, then as said.
        if (text && !(last?.kind === 'line' && last.who === who && last.text === text))
          out.push(node.isBlackScreen || !who ? { kind: 'note', text } : { kind: 'line', who, text })
        id = key(texts[0]?.next)
        continue
      }
      const paths = texts.map((t) => reach(key(t.next)))
      const rest = paths.slice(1).map((p) => new Set(p))
      const merge: string | null = paths[0].find((n) => !seen.has(n) && rest.every((p) => p.has(n))) ?? null
      const until = merge ? new Set([...stops, merge]) : stops
      const options = texts.map((t) => {
        const text = say(t.text)
        const lines = walk(key(t.next), until)
        const first = lines[0]
        return { text, lines: first && first.kind !== 'choice' && first.text === text ? lines.slice(1) : lines }
      })
      out.push({ kind: 'choice', options: options.filter((o) => o.text || o.lines.length) })
      id = merge
    }
    return out
  }

  return walk(key(task.initDialog) ?? Object.keys(items)[0] ?? null, new Set())
}

const countLines = (lines: StoryLine[]): number =>
  lines.reduce((n, l) => n + (l.kind === 'choice' ? 1 + l.options.reduce((m, o) => m + countLines(o.lines), 0) : 1), 0)

/** The quest's scenes in order (the keys are numbers: JavaScript lists them sorted). */
export function readStory(steps: Record<string, RawStep>): StoryScene[] {
  return Object.values(steps).map((s) => {
    const objectives = Object.values(s.story ?? {})
      .map((o) => ({ title: cleanText(o.title), lines: (o.taskData ?? []).flatMap(readTask) }))
      .filter((o) => o.lines.length > 0)
    return {
      id: s.id,
      title: cleanText(s.info?.title),
      description: cleanText(s.info?.description),
      objectives,
      count: objectives.reduce((n, o) => n + countLines(o.lines), 0)
    }
  })
}

export interface SummaryBlock {
  heading: boolean
  text: string
}

/** The wiki's summary as plain text blocks (parsed, never injected). */
export function readSummary(html: string): SummaryBlock[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('.mw-editsection, sup, style, script, figure, table').forEach((e) => e.remove())
  return [...doc.body.querySelectorAll('p, dt, dd, li, h3, h4')]
    .filter((e) => !e.querySelector('p, li, dd'))
    .map((e) => ({ heading: /^(DT|H\d)$/.test(e.tagName), text: (e.textContent ?? '').replace(/\s+/g, ' ').trim() }))
    .filter((b) => b.text.length > 0)
}
