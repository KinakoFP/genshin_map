import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { usePersistentState, writePersisted } from '../hooks/usePersistentState'
import { readStory } from '../lib/questStory'
import { chapterIconUrl } from '../lib/quests'
import {
  bookBlocks,
  bookParts,
  pageOf,
  paginate,
  type BookAct,
  type BookBlock,
  type Bookmark,
  type BookPage,
  type BookPart
} from '../lib/storyBook'

const SIZES = [0.88, 1, 1.15]
const TURN_MS = 560

/** Texts of the last acts read, in memory only. */
const texts = new Map<number, BookBlock[]>()
const KEEP = 3

async function loadAct(act: BookAct): Promise<BookBlock[]> {
  const known = texts.get(act.id)
  if (known) return known
  const blocks = bookBlocks(readStory(await window.api.getQuestStory(act.id)), act.title)
  texts.set(act.id, blocks)
  if (texts.size > KEEP) texts.delete(texts.keys().next().value!)
  return blocks
}

interface Geometry {
  /** Two pages side by side, or one when the window is narrow. */
  spread: 1 | 2
  w: number
  h: number
}

function geometry(): Geometry {
  const h = Math.max(320, Math.min(window.innerHeight - 124, 780))
  const two = window.innerWidth >= 860
  const room = two ? (window.innerWidth - 220) / 2 : window.innerWidth - 120
  return { spread: two ? 2 : 1, w: Math.round(Math.max(240, Math.min(room, h * 0.8))), h: Math.round(h) }
}

/** What one side shows: page 0 is the act's title page, then its text. */
interface Side {
  act: BookAct
  page: number
}

function Emblem({ parts }: { parts: BookPart[] }) {
  const at = (i: number, n: number, r: number): [number, number] => [
    150 + Math.sin((i * 2 * Math.PI) / n) * r,
    150 - Math.cos((i * 2 * Math.PI) / n) * r
  ]
  return (
    <svg viewBox="0 0 300 300" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="150" cy="150" r="146" />
      <circle cx="150" cy="150" r="140" />
      <path
        d={Array.from({ length: 72 }, (_, i) => `M${at(i, 72, i % 6 ? 134 : 128).join(' ')}L${at(i, 72, 140).join(' ')}`).join('')}
      />
      <circle cx="150" cy="150" r="104" />
      <circle cx="150" cy="150" r="66" />
      <ellipse cx="150" cy="150" rx="66" ry="25" transform="rotate(-24 150 150)" />
      <ellipse cx="150" cy="150" rx="66" ry="25" transform="rotate(66 150 150)" />
      <path d="M150 62l9 79 79 9-79 9-9 79-9-79-79-9 79-9z" className="book-emblem__star" />
      <circle cx="150" cy="150" r="8" fill="currentColor" />
      {parts.map((p, i) => {
        const [x, y] = at(i, parts.length, 104)
        return <circle key={p.chapter} cx={x} cy={y} r="7" fill={p.color} stroke="none" />
      })}
    </svg>
  )
}

function Block({ b, first }: { b: BookBlock; first: boolean }) {
  const cls = `book-p book-p--${b.kind}${b.depth ? ` is-in${b.depth}` : ''}${b.rest ? ' is-rest' : ''}`
  if (b.kind === 'scene') return <h3 className={cls}>{b.text}</h3>
  if (b.kind === 'intro' && first && !b.rest)
    return (
      <p className={`${cls} has-cap`}>
        <span className="book-cap">{b.text.charAt(0)}</span>
        {b.text.slice(1)}
      </p>
    )
  return (
    <p className={cls}>
      {b.who && !b.rest && <span className="book-who">{b.who}. </span>}
      {b.text}
    </p>
  )
}

const Blocks = ({ blocks, from, to }: { blocks: BookBlock[]; from: number; to: number }) => (
  <>
    {blocks.slice(from, to).map((b, i) => (
      <Block key={from + i} b={b} first={blocks[from + i - 1]?.kind === 'scene'} />
    ))}
  </>
)

/**
 * « L'histoire de Genshin »: every Archon quest one after the other, as a
 * book whose pages turn. Only the pages on screen exist (two, four while one
 * turns); an act's text is fetched when it is reached, and the reader's place
 * is kept at each page.
 */
export function StoryBook({ onClose }: { onClose: () => void }) {
  const [parts, setParts] = useState<BookPart[] | null>(null)
  const [listError, setListError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [mark, setMark] = usePersistentState<Bookmark | null>('bookMark', null)
  const [read, setRead] = usePersistentState<number[]>('bookRead', [])
  const [night, setNight] = usePersistentState('bookNight', false)
  const [size, setSize] = usePersistentState('bookSize', 1)
  const [view, setView] = useState<'cover' | 'toc' | 'page'>('cover')
  /** A nation's tab clicked while reading: its acts to pick from. */
  const [chooser, setChooser] = useState<number | null>(null)
  const toc = useRef<HTMLDivElement>(null)
  useEffect(() => setChooser(null), [view])
  const [geo, setGeo] = useState(geometry)

  /** Place in the book: a block, not a page (page numbers change with the window). Infinity: the act's end. */
  const [place, setPlace] = useState<{ act: BookAct; block: number } | null>(null)
  const [blocks, setBlocks] = useState<{ act: number; list: BookBlock[] } | null>(null)
  const [textError, setTextError] = useState(false)
  const [layout, setLayout] = useState<{ key: string; pages: BookPage[] } | null>(null)
  const [turn, setTurn] = useState<{ key: number; dir: 1 | -1; from: (Side | null)[]; pages: BookPage[]; list: BookBlock[] } | null>(null)
  /** Only looking (a tab, the contents): the bookmark stays until a page is turned. */
  const looking = useRef(false)
  const measure = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setListError(false)
    window.api.getQuestList().then(
      (d) => setParts(bookParts(d.quests)),
      () => setListError(true)
    )
  }, [attempt])
  const acts = useMemo(() => parts?.flatMap((p) => p.acts) ?? [], [parts])

  useEffect(() => {
    let t = 0
    const onResize = (): void => {
      clearTimeout(t)
      t = window.setTimeout(() => setGeo(geometry()), 120)
    }
    window.addEventListener('resize', onResize)
    return () => {
      clearTimeout(t)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // The act's text.
  const act = place?.act ?? null
  useEffect(() => {
    if (!act || view !== 'page') return
    let live = true
    setTextError(false)
    Promise.all([loadAct(act), document.fonts.load('18px "Alegreya Variable"'), document.fonts.load('18px "Alegreya SC"')]).then(
      ([list]) => live && setBlocks({ act: act.id, list }),
      () => live && setTextError(true)
    )
    return () => {
      live = false
    }
  }, [act?.id, view === 'page', attempt])

  // Its pages: every block measured once, off screen, then only kept as numbers.
  const list = act && blocks?.act === act.id ? blocks.list : null
  const key = act ? `${act.id}/${geo.w}/${geo.h}/${size}` : ''
  useLayoutEffect(() => {
    const box = measure.current
    if (!box || !list || layout?.key === key) return
    const heights = [...box.children].map((e) => e.getBoundingClientRect().height)
    setLayout({ key, pages: paginate(list, heights, box.parentElement!.clientHeight) })
    // `view`: the window may have been resized while on the contents.
  }, [key, list, layout?.key, view])
  const pages = list && layout?.key === key ? layout.pages : null

  /** Sides of the act: its title page, its text, and a blank one if odd. */
  const page = !place || place.block < 0 ? 0 : pages ? pageOf(pages, place.block) + 1 : 1
  const start = geo.spread === 2 ? page - (page % 2) : page
  const total = pages ? pages.length + 1 : 0
  const atEnd = !!pages && start + geo.spread >= total
  const index = act ? acts.findIndex((a) => a.id === act.id) : -1
  const nextAct = acts[index + 1] ?? null
  const prevAct = index > 0 ? acts[index - 1] : null

  // The bookmark follows the page; an act seen to its last page is read.
  const firstBlock = start === 0 ? -1 : (pages?.[start - 1]?.[0] ?? null)
  useEffect(() => {
    // Not before the act is laid out: until then the page shown is a stand-in.
    if (view !== 'page' || !act || !list || !pages || firstBlock === null || looking.current) return
    // Still in sight (reopened, or another window size): left where it is.
    const last = pages[Math.min(pages.length, start + geo.spread - 1) - 1]?.[1] ?? 0
    if (mark?.act === act.id && mark.block >= firstBlock && mark.block < last) return
    const m = { act: act.id, block: firstBlock, scene: list[Math.max(0, firstBlock)]?.scene ?? 0, scenes: (list[list.length - 1]?.scene ?? 0) + 1 }
    setMark(m)
    // At once: the app may be closed right after.
    writePersisted('bookMark', m)
  }, [view, act?.id, firstBlock, pages])
  useEffect(() => {
    if (view !== 'page' || !act || !atEnd || looking.current) return
    setRead((r) => (r.includes(act.id) ? r : [...r, act.id]))
    // The next act, ready for when the page turns.
    if (nextAct) loadAct(nextAct).catch(() => {})
  }, [view, act?.id, atEnd])

  const sides = (a: BookAct, first: number): (Side | null)[] =>
    Array.from({ length: geo.spread }, (_, i) => ({ act: a, page: first + i }))

  const open = useCallback((a: BookAct, block?: number): void => {
    setChooser(null)
    looking.current = block === undefined
    setTurn(null)
    setPlace({ act: a, block: block ?? -1 })
    setView('page')
  }, [])

  const go = (dir: 1 | -1): void => {
    if (!act || !pages || !list) return
    const to = start + dir * geo.spread
    let next: { act: BookAct; block: number } | null = null
    if (dir > 0 && atEnd) next = nextAct && { act: nextAct, block: -1 }
    else if (to < 0 || (dir < 0 && start === 0)) next = prevAct && { act: prevAct, block: Infinity }
    else next = { act, block: to === 0 ? -1 : pages[to - 1][0] }
    if (!next) return
    looking.current = false
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // Back to another act: its last page isn't known before it is laid out.
    setTurn(still || next.block === Infinity ? null : { key: (turn?.key ?? 0) + 1, dir, from: sides(act, start), pages, list })
    setPlace(next)
  }
  useEffect(() => {
    if (!turn) return
    const t = setTimeout(() => setTurn((cur) => (cur?.key === turn.key ? null : cur)), TURN_MS + 40)
    return () => clearTimeout(t)
  }, [turn?.key])

  const keys = useRef({ go, onClose, view, chooser })
  keys.current = { go, onClose, view, chooser }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const { go, onClose, view, chooser } = keys.current
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (chooser !== null) return setChooser(null)
        return view === 'cover' ? onClose() : setView('cover')
      }
      if (view !== 'page' || chooser !== null) return
      const dir = e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'PageUp' ? -1 : 0
      if (dir) {
        e.preventDefault()
        go(dir)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const marked = mark ? (acts.find((a) => a.id === mark.act) ?? null) : null

  /** Contents in two columns of about as many acts each, so all of it scrolls. */
  const columns = useMemo(() => {
    if (!parts) return []
    const total = parts.reduce((s, p) => s + p.acts.length + 2, 0)
    let used = 0
    const cut = parts.findIndex((p) => (used += p.acts.length + 2) >= total / 2) + 1
    return geo.spread === 2 ? [parts.slice(0, cut), parts.slice(cut)] : [parts]
  }, [parts, geo.spread])

  // A tab: on the contents, scrolls to its nation; while reading, lists its acts.
  const pickPart = (i: number): void => {
    if (view === 'toc') {
      toc.current?.querySelector(`[data-part="${i}"]`)?.scrollIntoView({ block: 'start' })
      return
    }
    setChooser((c) => (c === i ? null : i))
  }

  const actItem = (a: BookAct) => (
    <li key={a.id}>
      <button
        className={marked?.id === a.id ? 'is-here' : read.includes(a.id) ? 'is-read' : act?.id === a.id && view === 'page' ? 'is-open' : ''}
        onClick={() => (marked?.id === a.id ? resume() : open(a))}
      >
        <span>{a.short}</span>
        <span>
          {a.title}
          {marked?.id === a.id && mark && (
            <em>
              Ton marque-page, scène {mark.scene + 1} sur {mark.scenes}
            </em>
          )}
        </span>
        {read.includes(a.id) && <i aria-label="terminé">✓</i>}
      </button>
    </li>
  )
  const part = act && parts ? parts[act.part] : null
  const resume = (): void => {
    if (marked && mark) open(marked, mark.block)
    else if (acts[0]) open(acts[0], -1)
  }

  const renderSide = (s: Side | null, text: { pages: BookPage[]; list: BookBlock[] } | null, right: boolean, live: boolean) => {
    if (!s || !parts) return null
    const p = parts[s.act.part]
    if (s.page === 0)
      return (
        <div className="book-plate">
          <span className="book-plate__seal">{s.act.icon && <img src={chapterIconUrl(s.act.icon)} alt="" />}</span>
          <span className="book-plate__place">{p.place}</span>
          <h2>{s.act.title}</h2>
          <em>{s.act.label}</em>
        </div>
      )
    const range = text?.pages[s.page - 1]
    if (!text)
      return live ? (
        <div className="book-wait" role="status">
          {textError ? (
            <>
              Ces pages n’ont pas pu être chargées.
              <button onClick={() => setAttempt((n) => n + 1)}>Réessayer</button>
            </>
          ) : (
            'Un instant, la page arrive…'
          )}
        </div>
      ) : null
    if (!range) return <div className="book-wait book-wait--end">Fin de l’acte</div>
    return (
      <>
        <header>{right ? s.act.title : s.act.label}</header>
        <div className="book-text">
          <Blocks blocks={text.list} from={range[0]} to={range[1]} />
        </div>
        <footer>{s.page}</footer>
      </>
    )
  }

  const now = act ? sides(act, start) : []
  const text = pages && list ? { pages, list } : null
  const face = (s: Side | null, right: boolean, cls = '', from = false, id = '') => (
    <section
      key={id || (right ? 'right' : 'left')}
      className={`book-page ${right ? 'is-right' : 'is-left'} ${cls}`}
      aria-hidden={cls ? true : undefined}
    >
      {renderSide(s, from ? turn : text, right, !from)}
    </section>
  )
  const two = geo.spread === 2
  let leaves: JSX.Element[]
  if (!turn) leaves = two ? [face(now[0], false), face(now[1], true)] : [face(now[0], true)]
  else if (!two)
    leaves =
      turn.dir > 0
        ? [face(now[0], true), face(turn.from[0], true, 'is-front-next', true, `f${turn.key}`)]
        : [face(turn.from[0], true, '', true), face(now[0], true, 'is-back-prev', false, `b${turn.key}`)]
  else if (turn.dir > 0)
    leaves = [
      face(turn.from[0], false, '', true),
      face(now[1], true),
      face(turn.from[1], true, 'is-front-next', true, `f${turn.key}`),
      face(now[0], false, 'is-back-next', false, `b${turn.key}`)
    ]
  else
    leaves = [
      face(now[0], false),
      face(turn.from[1], true, '', true),
      face(turn.from[0], false, 'is-front-prev', true, `f${turn.key}`),
      face(now[1], true, 'is-back-prev', false, `b${turn.key}`)
    ]

  const done = acts.filter((a) => read.includes(a.id)).length
  const progress = acts.length > 1 ? Math.max(0, index) / (acts.length - 1) : 0
  const scene = list && pages ? list[Math.max(0, firstBlock ?? 0)]?.scene : undefined
  const style = {
    '--pw': `${geo.w}px`,
    '--ph': `${geo.h}px`,
    '--fs': `${(geo.h * 0.0285 * SIZES[size]).toFixed(2)}px`,
    '--nation': part?.color ?? '#d8c7a0',
    '--turn': `${TURN_MS}ms`
  } as CSSProperties

  return createPortal(
    <div
      className={`mini-dialog book${night ? ' is-night' : ''}${two ? '' : ' is-single'}`}
      role="dialog"
      aria-modal="true"
      aria-label="L’histoire de Genshin"
      style={style}
    >
      <div className="book-bar">
        {view === 'cover' ? (
          <span />
        ) : (
          <button onClick={() => (view === 'toc' ? (marked ? resume() : setView('cover')) : setView('toc'))}>
            {view === 'toc' ? (marked ? 'Retour au marque-page' : 'Retour à la couverture') : 'Sommaire'}
          </button>
        )}
        {view === 'page' && act && <span className="book-bar__title">{`${act.label} · ${act.title}`}</span>}
        <div>
          {view === 'page' && (
            <button onClick={() => setSize((s) => (s + 1) % SIZES.length)} title="Changer la taille du texte">
              Texte {['petit', 'moyen', 'grand'][size]}
            </button>
          )}
          {view !== 'cover' && <button onClick={() => setNight((v) => !v)}>{night ? 'Papier clair' : 'Papier de nuit'}</button>}
          <button onClick={onClose}>Fermer le livre</button>
        </div>
      </div>

      {view === 'cover' && (
        <div className="book-cover">
          <div className="book-cover__board">
            <div className="book-cover__frame">
              <div>
                <h1>
                  L’histoire
                  <br />
                  de Genshin
                </h1>
                <em>Les quêtes d’Archons, du premier jour à aujourd’hui</em>
              </div>
              <Emblem parts={parts ?? []} />
              <span>{parts?.length ? `${parts[0].place} à ${parts[parts.length - 1].place}` : ' '}</span>
            </div>
          </div>
          <div className="book-cover__side">
            {listError ? (
              <>
                <h2>Le livre ne s’ouvre pas</h2>
                <p>La liste des quêtes est injoignable. Vérifie ta connexion.</p>
                <button className="book-cta" onClick={() => setAttempt((n) => n + 1)}>
                  Réessayer
                </button>
              </>
            ) : !parts ? (
              <p role="status">Le livre se prépare…</p>
            ) : (
              <>
                {marked && mark ? (
                  <>
                    <p>Ton marque-page est ici</p>
                    <h2>{marked.title}</h2>
                    <p className="book-cover__where">
                      {marked.label}, {parts[marked.part].place}
                      <br />
                      Scène {mark.scene + 1} sur {mark.scenes}
                    </p>
                  </>
                ) : (
                  <>
                    <h2>Tout commence par une chute</h2>
                    <p className="book-cover__where">
                      {acts.length} actes à lire dans l’ordre, avec tous leurs dialogues. Le livre garde ta page.
                    </p>
                  </>
                )}
                <button className="book-cta" onClick={resume} autoFocus>
                  {marked ? 'Reprendre la lecture' : 'Commencer la lecture'}
                </button>
                <button className="book-link" onClick={() => setView('toc')}>
                  Ouvrir le sommaire
                </button>
                {done > 0 && (
                  <p className="book-cover__done">
                    {done} acte{done > 1 ? 's' : ''} terminé{done > 1 ? 's' : ''} sur {acts.length}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {view !== 'cover' && parts && (
        <div className="book-open">
          <div className="book-board" />
          {parts.map((p, i) => {
            const past = view === 'page' && two && !!act && i < act.part
            return (
              <button
                key={p.chapter}
                className={`book-tab${past ? ' is-past' : ''}${(chooser ?? (view === 'page' ? act?.part : -1)) === i ? ' is-on' : ''}`}
                aria-expanded={view === 'page' ? chooser === i : undefined}
                style={{ '--tab': p.color, top: `${((i + 0.25) / parts.length) * 100}%`, height: `${88 / parts.length}%` } as CSSProperties}
                onClick={() => pickPart(i)}
                title={`${p.place}, ${lowerFirst(p.chapter)}`}
              >
                {p.place}
              </button>
            )
          })}
          <div className="book-stack" style={{ left: -4 - progress * 8, right: -12 + progress * 8 }} />
          {view === 'toc' ? (
            <div className="book-toc" ref={toc}>
              {columns.map((col, c) => (
                <div key={c}>
                  {c === 0 && <h2>Sommaire</h2>}
                  {col.map((p) => (
                <section key={p.chapter} data-part={parts.indexOf(p)}>
                  <h3>
                    {p.place} <em>{p.chapter}</em>
                  </h3>
                  <ol>
                    {p.acts.map(actItem)}
                  </ol>
                </section>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="book-pages">{leaves}</div>
              {chooser !== null && (
                <div className="book-chooser" role="dialog" aria-label={`Actes : ${parts[chooser].place}`}>
                  <header>
                    <span className="book-chooser__dot" style={{ background: parts[chooser].color }} />
                    <h3>
                      {parts[chooser].place} <em>{parts[chooser].chapter}</em>
                    </h3>
                    <button onClick={() => setChooser(null)} aria-label="Fermer la liste des actes">
                      ✕
                    </button>
                  </header>
                  <ol className="book-acts">{parts[chooser].acts.map(actItem)}</ol>
                </div>
              )}
              <span className="book-ribbon" />
              <button
                className="book-arrow is-prev"
                data-pad-page="prev"
                onClick={() => go(-1)}
                disabled={!pages || (start === 0 && !prevAct)}
                aria-label="Page précédente"
              >
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M14 3 6 11l8 8" />
                </svg>
              </button>
              <button
                className="book-arrow is-next"
                data-pad-page="next"
                onClick={() => go(1)}
                disabled={!pages || (atEnd && !nextAct)}
                aria-label="Page suivante"
                autoFocus
              >
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="m8 3 8 8-8 8" />
                </svg>
              </button>
            </>
          )}
        </div>
      )}
      {view === 'page' && (
        <p className="book-status">
          {pages && list && scene !== undefined
            ? `Scène ${scene + 1} sur ${list[list.length - 1].scene + 1} · ${atEnd ? 'fin de l’acte' : `page ${Math.max(1, start)} sur ${pages.length}`}`
            : ' '}
        </p>
      )}
      {view === 'page' && list && !pages && (
        <section className="book-page is-right book-measure" aria-hidden="true">
          <header>.</header>
          <div className="book-text">
            <div ref={measure}>
              <Blocks blocks={list} from={0} to={list.length} />
            </div>
          </div>
          <footer>.</footer>
        </section>
      )}
    </div>,
    document.body
  )
}

const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)
