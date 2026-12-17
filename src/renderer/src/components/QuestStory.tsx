import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBuildNames } from '../data/buildNamesStore'
import { iconUrl } from '../lib/builds'
import { chapterIconUrl, cleanText, typeLabel, wikiUrl, type Quest } from '../lib/quests'
import { readStory, readSummary, type StoryLine, type StoryScene, type SummaryBlock } from '../lib/questStory'

interface Loaded {
  /** Null while loading. */
  scenes: StoryScene[] | null
  error: string | null
  /** Undefined while loading, null when the wiki has none. */
  summary: SummaryBlock[] | null | undefined
}

/** Last quests read, in memory only. */
const recent = new Map<number, Loaded>()
const KEEP = 4

function useStory(quest: Quest, attempt: number): Loaded {
  const [data, setData] = useState<Loaded>(() => recent.get(quest.id) ?? { scenes: null, error: null, summary: undefined })
  useEffect(() => {
    if (recent.has(quest.id)) return
    let live = true
    setData({ scenes: null, error: null, summary: undefined })
    const story = window.api.getQuestStory(quest.id).then(readStory)
    // Missing or unreachable wiki: the game's own texts are enough.
    const summary = window.api
      .getQuestSummary(quest.route)
      .then((s) => (s ? readSummary(s.html) : null))
      .then((s) => (s?.length ? s : null))
    story.then(
      (scenes) => live && setData((d) => ({ ...d, scenes })),
      (e) => live && setData((d) => ({ ...d, error: String(e) }))
    )
    summary.catch(() => null).then((s) => live && setData((d) => ({ ...d, summary: s })))
    Promise.all([story, summary]).then(
      ([scenes, s]) => {
        recent.set(quest.id, { scenes, error: null, summary: s })
        if (recent.size > KEEP) recent.delete(recent.keys().next().value!)
      },
      () => {}
    )
    return () => {
      live = false
    }
  }, [quest.id, quest.route, attempt])
  return data
}

/** Portraits of the playable characters, by the name written in the dialogues. */
function usePortraits(): Map<string, string> {
  const idx = useBuildNames()
  return useMemo(() => new Map(Object.values(idx?.names.avatars ?? {}).map((a) => [a.name, a.icon])), [idx])
}

function Lines({ lines, portraits }: { lines: StoryLine[]; portraits: Map<string, string> }) {
  return (
    <>
      {lines.map((l, i) => {
        if (l.kind === 'note')
          return (
            <p key={i} className="story-note">
              {l.text}
            </p>
          )
        if (l.kind === 'choice')
          return (
            <div key={i} className="story-choice">
              {l.options.map((o, j) => (
                <div key={j} className="story-choice__option">
                  <p className="story-choice__text">{o.text}</p>
                  {o.lines.length > 0 && <Lines lines={o.lines} portraits={portraits} />}
                </div>
              ))}
            </div>
          )
        const before = lines[i - 1]
        const same = before?.kind === 'line' && before.who === l.who
        const icon = portraits.get(l.who)
        return (
          <div key={i} className={`story-line${same ? ' is-same' : ''}`}>
            <span className="story-line__face" aria-hidden="true">
              {!same && (icon ? <img src={iconUrl(icon)} alt="" loading="lazy" decoding="async" /> : l.who.slice(0, 1))}
            </span>
            <div>
              {!same && <b>{l.who}</b>}
              <p>{l.text}</p>
            </div>
          </div>
        )
      })}
    </>
  )
}

/**
 * A quest's whole story in the middle of the screen, fetched when it opens:
 * an overview (the game's own words, then the wiki's summary), and every
 * scene with its dialogue. One scene is on the page at a time.
 */
export function QuestStory({
  quest,
  done,
  next,
  onOpen,
  onClose
}: {
  quest: Quest
  done: boolean
  next: Quest | null
  onOpen: (id: number) => void
  onClose: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const { scenes, error, summary } = useStory(quest, attempt)
  /** -1: the overview. */
  const [at, setAt] = useState(-1)
  /** The summary tells the ending: asked for when the quest isn't done. */
  const [spoil, setSpoil] = useState(done)
  const portraits = usePortraits()
  const reader = useRef<HTMLDivElement>(null)
  const scene = scenes?.[at]

  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  })
  useEffect(() => {
    if (reader.current) reader.current.scrollTop = 0
  }, [at])

  const chapter = cleanText(quest.chapter)
  const meta = [typeLabel(quest.type), chapter !== quest.name && chapter, quest.region].filter(Boolean).join(' · ')
  const go = (i: number): void => setAt(i)

  return createPortal(
    <div
      className="mini-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-title"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="mini-dialog__panel story">
        <header className="story__head">
          {quest.icon && <img src={chapterIconUrl(quest.icon)} alt="" />}
          <div>
            <span className="eyebrow">{meta}</span>
            <h2 id="story-title">{quest.name}</h2>
          </div>
          <button className="ghost-btn" onClick={onClose} autoFocus>
            Fermer
          </button>
        </header>
        {error ? (
          <p className="story__state">
            Impossible de charger l’histoire.{' '}
            <button className="link-btn" onClick={() => setAttempt((n) => n + 1)}>
              Réessayer
            </button>
          </p>
        ) : !scenes ? (
          <p className="story__state" role="status">
            Chargement de l’histoire…
          </p>
        ) : (
          <div className="story__body">
            <nav className="story__nav" aria-label="Scènes">
              <button className={at === -1 ? 'is-on' : ''} aria-current={at === -1} onClick={() => go(-1)}>
                Vue d’ensemble
              </button>
              {scenes.map((s, i) => (
                <button key={s.id} className={at === i ? 'is-on' : ''} aria-current={at === i} onClick={() => go(i)}>
                  <span>{i + 1}</span>
                  {s.title || quest.name}
                </button>
              ))}
            </nav>
            <div className="story__reader" ref={reader}>
              <div className="story__bar">
                <button className="link-btn" disabled={at < 0} onClick={() => go(at - 1)}>
                  ‹ Avant
                </button>
                <span>{at < 0 ? 'Vue d’ensemble' : `Scène ${at + 1} / ${scenes.length}`}</span>
                {at < scenes.length - 1 ? (
                  <button className="link-btn" onClick={() => go(at + 1)}>
                    {at < 0 ? 'Lire les scènes ›' : 'Suite ›'}
                  </button>
                ) : next ? (
                  <button className="link-btn" onClick={() => onOpen(next.id)} title={next.name}>
                    Quête suivante ›
                  </button>
                ) : (
                  <button className="link-btn" disabled>
                    Fin
                  </button>
                )}
              </div>
              {scene ? (
                <article className="story__text" key={scene.id}>
                  <h3>{scene.title || quest.name}</h3>
                  {scene.description && <p className="story__intro">{scene.description}</p>}
                  {scene.objectives.map((o, i) => (
                    <Fragment key={i}>
                      {o.title && <h4>{o.title}</h4>}
                      <Lines lines={o.lines} portraits={portraits} />
                    </Fragment>
                  ))}
                  {scene.count === 0 && <p className="story-note">Pas de dialogue enregistré pour cette scène.</p>}
                </article>
              ) : (
                <article className="story__text">
                  <h3>Le fil de la quête</h3>
                  <ol className="story__outline">
                    {scenes.map((s, i) => (
                      <li key={s.id}>
                        <button className="link-btn" onClick={() => go(i)}>
                          {s.title || quest.name}
                        </button>
                        {s.description && <p>{s.description}</p>}
                      </li>
                    ))}
                  </ol>
                  {summary !== null && <h3>Le résumé complet</h3>}
                  {summary === undefined && <p className="story-note">Chargement du résumé…</p>}
                  {summary && !spoil && (
                    <p className="story__spoil">
                      Il raconte toute la quête, fin comprise.
                      <button className="outline-btn" onClick={() => setSpoil(true)}>
                        Afficher le résumé
                      </button>
                    </p>
                  )}
                  {summary && spoil && (
                    <div lang="en">
                      {summary.map((b, i) => (b.heading ? <h4 key={i}>{b.text}</h4> : <p key={i}>{b.text}</p>))}
                    </div>
                  )}
                  {summary && (
                    <p className="story__source">
                      En anglais, écrit par les joueurs du{' '}
                      <button className="link-btn" onClick={() => void window.api.openWiki(wikiUrl(quest.route))}>
                        wiki Genshin Impact
                      </button>{' '}
                      (licence CC BY-SA).
                    </p>
                  )}
                </article>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
