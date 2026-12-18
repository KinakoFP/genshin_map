import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { QuestStats } from '../hooks/useQuests'
import { formatDuration } from '../lib/questTime'
import type { QuestType } from '../../../shared/questTypes'
import type { QuestsState } from '../hooks/useQuests'
import { usePersistentState } from '../hooks/usePersistentState'
import { QuestStory } from './QuestStory'
import { Fill } from './Fill'
import {
  PRIMOGEM_ID,
  QUEST_TYPES,
  chapterIconUrl,
  cleanText,
  itemIconUrl,
  norm,
  seriesKey,
  sumRewards,
  typeLabel,
  wikiUrl,
  type Quest
} from '../lib/quests'

const fmt = (n: number): string => n.toLocaleString('fr-FR')

const REGION_ORDER = [
  'Mondstadt',
  'Liyue',
  'Inazuma',
  'Sumeru',
  'Fontaine',
  'Natlan',
  'Nod-Krai',
  'Snezhnaya',
  'Enkanomiya',
  'Mines souterraines du Gouffre',
  "Mer d'antan",
  'Montagne sacrée ancienne',
  "Temple de l'espace",
  'Lune de givre'
]
const LEFTOVER = ['Autres quêtes du monde', 'Divers']

/** Event quests are mostly gone from the game: hidden until asked for. */
const DEFAULT_TYPES: QuestType[] = ['aq', 'lq', 'wq', 'iq']

function PrimoIcon({ size = 14 }: { size?: number }) {
  return <img className="quest-primo" src={itemIconUrl('UI_ItemIcon_201')} alt="" width={size} height={size} />
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <span className="quest-bar" aria-hidden="true">
      <Fill pct={total ? (done / total) * 100 : 0} />
    </span>
  )
}

function PinIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path
        d="M8 14.5s4.5-4.3 4.5-8a4.5 4.5 0 1 0-9 0c0 3.7 4.5 8 4.5 8z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <circle cx="8" cy="6.5" r="1.5" fill="currentColor" />
    </svg>
  )
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="check quest-check" title={checked ? 'Marquer comme à faire' : 'Marquer comme faite'}>
      <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} />
      <span className="check__box" aria-hidden="true" />
    </label>
  )
}

/**
 * "Quêtes" tab: every quest of the game (Project Amber, loaded at runtime),
 * by type and section, with progress, primogems still to earn, filters, and
 * a detail page (steps, rewards, start on the map, wiki guide).
 */
export function QuestPanel({
  state,
  openId,
  onOpen,
  showOnMap,
  onToggleShowOnMap,
  onLocate,
  onVisibleChange
}: {
  state: QuestsState
  openId: number | null
  onOpen: (id: number | null) => void
  showOnMap: boolean
  onToggleShowOnMap: () => void
  onLocate: (q: Quest) => void
  /** The quests the filters keep (the map shows those when showOnMap). */
  onVisibleChange: (quests: Quest[]) => void
}) {
  const { quests, details, status, isDone, isStepDone, sync, stats } = state
  const [query, setQuery] = useState('')
  const [types, setTypes] = usePersistentState<QuestType[]>('questTypes', DEFAULT_TYPES)
  const [region, setRegion] = usePersistentState<string>('questRegion', '')
  const [hideDone, setHideDone] = usePersistentState('questHideDone', false)
  const [groupBy, setGroupBy] = usePersistentState<GroupBy>('questGroupBy', 'category')
  const [sortBy, setSortBy] = usePersistentState<SortBy>('questSort', 'game')
  /** Quest whose story is open in the middle of the screen. */
  const [storyId, setStoryId] = useState<number | null>(null)
  const [openSections, setOpenSections] = useState<Set<string>>(new Set())
  const [limit, setLimit] = useState(LIST_PAGE)

  const byType = useMemo(() => {
    const m = new Map<QuestType, { total: number; done: number }>()
    for (const q of quests) {
      const e = m.get(q.type) ?? { total: 0, done: 0 }
      e.total++
      if (isDone(q)) e.done++
      m.set(q.type, e)
    }
    return m
  }, [quests, isDone])

  const regions = useMemo(
    () => [...new Set(quests.map((q) => q.region).filter((r): r is string => !!r))].sort(byRegion),
    [quests]
  )

  // Every part of each series, in order (detail page: previous / next part).
  const seriesParts = useMemo(() => {
    const m = new Map<string, Quest[]>()
    for (const q of quests) m.set(seriesKey(q), [...(m.get(seriesKey(q)) ?? []), q])
    for (const list of m.values()) list.sort((a, b) => (a.part ?? 0) - (b.part ?? 0) || a.id - b.id)
    return m
  }, [quests])

  const q = norm(query)
  const filtered = useMemo(
    () =>
      quests.filter(
        (x) =>
          types.includes(x.type) &&
          (!region || x.region === region) &&
          (!hideDone || !isDone(x)) &&
          (!q || norm(`${x.name} ${x.chapter ?? ''} ${x.section} ${x.series} ${x.route}`).includes(q))
      ),
    [quests, types, region, hideDone, isDone, q]
  )
  useEffect(() => onVisibleChange(filtered), [filtered, onVisibleChange])

  const statsOf = useMemo(() => {
    const m = new Map<number, QuestStats>()
    for (const x of filtered) m.set(x.id, stats(x))
    return (x: Quest): QuestStats => m.get(x.id) ?? stats(x)
  }, [filtered, stats])

  const groups = useMemo(
    () => buildGroups(filtered, groupBy, sortBy, statsOf, isDone),
    [filtered, groupBy, sortBy, statsOf, isDone]
  )

  const scope = useMemo(() => quests.filter((x) => types.includes(x.type) && (!region || x.region === region)), [
    quests,
    types,
    region
  ])
  const scopeDone = scope.filter(isDone).length
  const primos = useMemo(
    () => sumRewards(scope.filter((x) => !isDone(x)), details, isStepDone).get(PRIMOGEM_ID) ?? 0,
    [scope, details, isDone, isStepDone]
  )
  const timeLeft = useMemo(() => {
    let t = 0
    let known = 0
    for (const x of scope) {
      const s = stats(x).seconds
      if (s !== null) {
        t += s
        known++
      }
    }
    return { seconds: t, known }
  }, [scope, stats])

  const openStory = (id: number): void => {
    onOpen(id)
    setStoryId(id)
  }
  const open = openId !== null ? quests.find((x) => x.id === openId) : undefined
  if (open) {
    const parts = seriesParts.get(seriesKey(open)) ?? [open]
    return (
      <>
        <QuestDetail
          quest={open}
          state={state}
          parts={parts}
          onOpen={onOpen}
          onBack={() => onOpen(null)}
          onLocate={onLocate}
          onStory={() => setStoryId(open.id)}
        />
        {storyId === open.id && (
          <QuestStory
            key={open.id}
            quest={open}
            done={state.isDone(open)}
            next={parts[parts.indexOf(open) + 1] ?? null}
            onOpen={openStory}
            onClose={() => setStoryId(null)}
          />
        )}
      </>
    )
  }

  if (status === 'loading' && quests.length === 0) return <p className="empty-note">Chargement des quêtes…</p>
  if (status === 'error' && quests.length === 0)
    return (
      <div className="empty-note">
        Impossible de charger les quêtes ({state.error}).{' '}
        <button className="link-btn" onClick={state.reload}>
          Réessayer
        </button>
      </div>
    )

  const toggleType = (t: QuestType): void =>
    setTypes((prev) => (prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t]))
  const searching = q.length > 0
  const toggleSection = (key: string): void =>
    setOpenSections((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const pace = state.pace

  return (
    <div className="quests">
      <section className="quest-summary" aria-label="Progression">
        <div className="quest-summary__main">
          <span className="quest-summary__pct">{scope.length ? Math.floor((scopeDone / scope.length) * 100) : 0} %</span>
          <span className="quest-summary__count">
            {fmt(scopeDone)} / {fmt(scope.length)} quêtes faites
            {region && <span className="quest-summary__region"> · {region}</span>}
          </span>
        </div>
        <Progress done={scopeDone} total={scope.length} />
        <div className="quest-summary__stats">
          <span className="quest-summary__stat" title="Primogemmes des quêtes pas encore faites (filtres actuels)">
            <PrimoIcon size={16} />
            <span>
              <strong>{fmt(primos)}</strong> à gagner
            </span>
          </span>
          {timeLeft.known > 0 && (
            <span
              className="quest-summary__stat"
              title={`Temps estimé des quêtes restantes (${fmt(timeLeft.known)} quêtes avec des étapes connues)`}
            >
              <ClockIcon />
              <span>
                <strong>≈ {formatDuration(timeLeft.seconds)}</strong> restantes
              </span>
            </span>
          )}
        </div>
        <span className="quest-summary__sync">
          {pace.samples > 0
            ? `Durées ajustées à ta vitesse (×${pace.factor.toFixed(2).replace('.', ',')}, ${pace.samples} quête${pace.samples > 1 ? 's' : ''} chronométrée${pace.samples > 1 ? 's' : ''})`
            : 'Durées estimées : lance le chrono sur une quête pour les ajuster à ta vitesse'}
        </span>
        {sync && (
          <span className="quest-summary__sync">
            {sync.phase === 'details' ? 'Récupération des étapes et récompenses' : 'Placement des quêtes sur la carte'} ·{' '}
            {sync.done} / {sync.total}
          </span>
        )}
      </section>

      <div className="quest-types" role="group" aria-label="Types de quêtes">
        {QUEST_TYPES.map(({ type, short, label }) => {
          const c = byType.get(type)
          if (!c) return null
          const on = types.includes(type)
          return (
            <button
              key={type}
              className={`quest-type quest-type--${type}${on ? ' is-on' : ''}`}
              aria-pressed={on}
              title={label}
              onClick={() => toggleType(type)}
            >
              <span className="quest-type__name">{short}</span>
              <span className="quest-type__count">
                {c.done}/{c.total}
              </span>
            </button>
          )
        })}
      </div>

      <div className="quest-tools">
        <label className="line-field">
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
            <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M10.5 10.5 L14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            placeholder="Rechercher une quête, une série, un perso…"
            aria-label="Rechercher une quête"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="quest-tools__grid">
          <label className="quest-field">
            <span>Ranger par</span>
            <select className="quest-select" value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
              {GROUPS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
          <label className="quest-field">
            <span>Trier par</span>
            <select className="quest-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
              {SORTS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
          <label className="quest-field">
            <span>Région</span>
            <select className="quest-select" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">Toutes</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="quest-tools__row">
          <button className={`quest-toggle${hideDone ? ' is-on' : ''}`} onClick={() => setHideDone((v) => !v)}>
            Masquer les faites
          </button>
          <button
            className={`quest-toggle${showOnMap ? ' is-on' : ''}`}
            onClick={onToggleShowOnMap}
            title="Afficher le départ des quêtes à faire (filtres actuels) sur la carte"
          >
            <PinIcon /> Sur la carte
          </button>
        </div>
        {sortBy !== 'game' && (
          <p className="quest-tools__hint">{SORTS.find((x) => x.value === sortBy)?.hint}</p>
        )}
      </div>

      {groups.length === 0 && <p className="empty-note">Aucune quête ne correspond.</p>}
      {groupBy === 'list' || groupBy === 'series' ? (
        <>
          <ul className="quest-list">
            {groups.slice(0, limit).map((g) =>
              g.quests.length === 1 && groupBy === 'list' ? (
                <QuestRow key={g.key} quest={g.quests[0]} state={state} stats={statsOf(g.quests[0])} onOpen={() => openStory(g.quests[0].id)} showSeries />
              ) : g.quests.length === 1 ? (
                <QuestRow key={g.key} quest={g.quests[0]} state={state} stats={statsOf(g.quests[0])} onOpen={() => openStory(g.quests[0].id)} />
              ) : (
                <SeriesBlock
                  key={g.key}
                  group={g}
                  expanded={searching || openSections.has(g.key)}
                  onToggle={() => toggleSection(g.key)}
                  state={state}
                  statsOf={statsOf}
                  onOpen={openStory}
                />
              )
            )}
          </ul>
          {groups.length > limit && (
            <button className="link-btn quest-more" onClick={() => setLimit((n) => n + LIST_PAGE)}>
              Afficher plus ({fmt(groups.length - limit)} restantes)
            </button>
          )}
        </>
      ) : (
        groups.map((g) => {
          const expanded = searching || openSections.has(g.key) || groups.length === 1
          return (
            <section key={g.key} className={`quest-section${expanded ? ' is-open' : ''}`}>
              <button className="quest-section__head" onClick={() => toggleSection(g.key)} aria-expanded={expanded}>
                {g.type && <span className={`quest-dot quest-dot--${g.type}`} aria-hidden="true" />}
                <span className="quest-section__title">{g.title}</span>
                <GroupMeta group={g} />
                <span className="quest-section__count">
                  {g.done}/{g.quests.length}
                </span>
                <svg className="quest-section__chev" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                  <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
              <Progress done={g.done} total={g.quests.length} />
              {expanded && (
                <ul className="quest-list">
                  {g.quests.map((x) => (
                    <QuestRow
                      key={x.id}
                      quest={x}
                      state={state}
                      stats={statsOf(x)}
                      onOpen={() => openStory(x.id)}
                      showSeries={groupBy !== 'category' || x.type === 'wq' || x.type === 'iq'}
                    />
                  ))}
                </ul>
              )}
            </section>
          )
        })
      )}
    </div>
  )
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" className="quest-clock">
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 4.8V8l2.2 1.6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

/** Time left · primogems left · yield, for a group header. */
function GroupMeta({ group }: { group: QuestGroup }) {
  const parts: string[] = []
  if (group.seconds !== null && group.seconds > 0) parts.push(`~${formatDuration(group.seconds)}`)
  return (
    <span className="quest-meta">
      {parts.map((p) => (
        <span key={p}>{p}</span>
      ))}
      {group.primos > 0 && (
        <span className="quest-meta__primos">
          <PrimoIcon size={11} />
          {fmt(group.primos)}
        </span>
      )}
    </span>
  )
}

function SeriesBlock({
  group,
  expanded,
  onToggle,
  state,
  statsOf,
  onOpen
}: {
  group: QuestGroup
  expanded: boolean
  onToggle: () => void
  state: QuestsState
  statsOf: (q: Quest) => QuestStats
  onOpen: (id: number) => void
}) {
  const perHour = group.seconds && group.seconds > 0 ? (group.primos / group.seconds) * 3600 : 0
  return (
    <li className={`quest-series${expanded ? ' is-open' : ''}${group.done === group.quests.length ? ' is-done' : ''}`}>
      <button className="quest-series__head" onClick={onToggle} aria-expanded={expanded}>
        <span className={`quest-dot quest-dot--${group.type}`} aria-hidden="true" />
        <span className="quest-series__text">
          <span className="quest-series__name">{group.title}</span>
          <span className="quest-row__sub">
            {group.quests.length} parties · {group.done}/{group.quests.length} faites
            {group.region ? ` · ${group.region}` : ''}
          </span>
        </span>
        <span className="quest-series__end">
          <GroupMeta group={group} />
          {perHour > 0 && <span className="quest-series__yield">{fmt(Math.round(perHour))} ✦/h</span>}
        </span>
      </button>
      <Progress done={group.done} total={group.quests.length} />
      {expanded && (
        <ul className="quest-list quest-series__parts">
          {group.quests.map((x) => (
            <QuestRow key={x.id} quest={x} state={state} stats={statsOf(x)} onOpen={() => onOpen(x.id)} />
          ))}
        </ul>
      )}
    </li>
  )
}

function QuestRow({
  quest,
  state,
  stats,
  onOpen,
  showSeries = false
}: {
  quest: Quest
  state: QuestsState
  stats: QuestStats
  onOpen: () => void
  /** Name the series ("Aranyaka · Partie 2") when rows are not under it. */
  showSeries?: boolean
}) {
  const done = state.isDone(quest)
  const steps = state.details[quest.id]?.steps
  const stepsDone = steps?.filter((s) => state.isStepDone(s.id)).length ?? 0
  const chapter = cleanText(quest.chapter)
  const sub = [
    quest.part !== null
      ? showSeries
        ? `${quest.series} · Partie ${quest.part}`
        : `Partie ${quest.part}`
      : chapter && chapter !== quest.name
        ? chapter
        : '',
    steps && steps.length > 1 ? `${stepsDone}/${steps.length} étapes` : '',
    state.timers[quest.id] ? 'chrono en cours' : ''
  ].filter(Boolean)
  return (
    <li className={`quest-row${done ? ' is-done' : ''}`}>
      <Check checked={done} onChange={() => state.toggleQuest(quest)} label={`Quête faite : ${quest.name}`} />
      <button className="quest-row__main" onClick={onOpen}>
        <span className="quest-row__name">{quest.name}</span>
        {sub.length > 0 && <span className="quest-row__sub">{sub.join(' · ')}</span>}
      </button>
      <span className="quest-row__end">
        {quest.pointIds.length > 0 && (
          <span className="quest-row__pin" title="Départ indiqué sur la carte">
            <PinIcon />
          </span>
        )}
        {!done && stats.seconds !== null && stats.seconds > 0 && (
          <span className="quest-row__time" title="Temps estimé restant">
            ~{formatDuration(stats.seconds)}
          </span>
        )}
        {stats.primos > 0 && (
          <span className="quest-row__primos">
            <PrimoIcon size={12} />
            {stats.primos}
          </span>
        )}
      </span>
    </li>
  )
}

type GroupBy = 'category' | 'series' | 'region' | 'list'
type SortBy = 'game' | 'short' | 'primos' | 'yield'
const GROUPS: { value: GroupBy; label: string }[] = [
  { value: 'category', label: 'Catégorie' },
  { value: 'series', label: 'Série' },
  { value: 'region', label: 'Région' },
  { value: 'list', label: 'Aucun (liste)' }
]
const SORTS: { value: SortBy; label: string; hint: string }[] = [
  { value: 'game', label: 'Ordre du jeu', hint: '' },
  { value: 'short', label: 'Plus courtes', hint: 'Les plus rapides à finir d’abord (temps restant estimé).' },
  { value: 'primos', label: 'Plus de primogemmes', hint: 'Celles qui rapportent le plus de primogemmes d’abord.' },
  {
    value: 'yield',
    label: 'Meilleur rendement',
    hint: 'Le plus de primogemmes par heure de jeu d’abord : courtes et rentables en tête.'
  }
]
const LIST_PAGE = 150

interface QuestGroup {
  key: string
  title: string
  type: QuestType | null
  region: string | null
  quests: Quest[]
  done: number
  /** Time left (null when no quest of it has step data). */
  seconds: number | null
  primos: number
}

const byRegion = (a: string, b: string): number => {
  const ia = REGION_ORDER.indexOf(a)
  const ib = REGION_ORDER.indexOf(b)
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
}

function buildGroups(
  quests: Quest[],
  groupBy: GroupBy,
  sortBy: SortBy,
  statsOf: (q: Quest) => QuestStats,
  isDone: (q: Quest) => boolean
): QuestGroup[] {
  const m = new Map<string, QuestGroup>()
  const typeOrder = QUEST_TYPES.map((t) => t.type)
  for (const x of quests) {
    const key =
      groupBy === 'category'
        ? `${x.type}:${x.section}`
        : groupBy === 'series'
          ? seriesKey(x)
          : groupBy === 'region'
            ? (x.region ?? '')
            : String(x.id)
    const g = m.get(key) ?? {
      key,
      title:
        groupBy === 'category'
          ? x.section
          : groupBy === 'series'
            ? x.series
            : groupBy === 'region'
              ? (x.region ?? 'Lieu inconnu')
              : x.name,
      type: groupBy === 'region' ? null : x.type,
      region: x.region,
      quests: [],
      done: 0,
      seconds: null,
      primos: 0
    }
    g.quests.push(x)
    if (isDone(x)) g.done++
    const s = statsOf(x)
    if (s.seconds !== null) g.seconds = (g.seconds ?? 0) + s.seconds
    g.primos += s.primos
    if (g.region !== x.region) g.region = g.region ?? x.region
    m.set(key, g)
  }
  const groups = [...m.values()]

  const metric = (secs: number | null, primos: number): number => {
    if (sortBy === 'short') return secs === null ? Infinity : secs
    if (sortBy === 'primos') return -primos
    if (sortBy === 'yield') return secs && secs > 0 && primos > 0 ? -(primos / secs) : Infinity
    return 0
  }
  const byMetric = <T,>(get: (t: T) => [number | null, number]) => (a: T, b: T): number => {
    const ma = metric(...get(a))
    const mb = metric(...get(b))
    return ma === mb ? 0 : ma < mb ? -1 : 1
  }
  // Inside a group: series parts in order; otherwise by the chosen sort.
  for (const g of groups) {
    if (groupBy === 'series') g.quests.sort((a, b) => (a.part ?? 0) - (b.part ?? 0) || a.id - b.id)
    else if (sortBy !== 'game') {
      const cmp = byMetric<Quest>((q) => {
        const s = statsOf(q)
        return [s.seconds, s.primos]
      })
      g.quests.sort((a, b) => cmp(a, b) || a.id - b.id)
    }
  }
  // Done groups sink when sorting by gain: nothing left to win there.
  const gameOrder = (a: QuestGroup, b: QuestGroup): number => {
    if (groupBy === 'region') return byRegion(a.region ?? '~', b.region ?? '~')
    const rank = (g: QuestGroup): number => {
      if (groupBy !== 'category' || (g.type !== 'wq' && g.type !== 'iq')) return 0
      const r = REGION_ORDER.indexOf(g.title)
      if (r >= 0) return r
      return LEFTOVER.includes(g.title) ? 200 : 100
    }
    return (
      typeOrder.indexOf(a.type ?? 'aq') - typeOrder.indexOf(b.type ?? 'aq') ||
      rank(a) - rank(b) ||
      (rank(a) === 100 ? a.title.localeCompare(b.title) : a.quests[0].id - b.quests[0].id)
    )
  }
  const sortGroups = groupBy === 'series' || groupBy === 'list'
  const cmp = byMetric<QuestGroup>((g) => [g.seconds, g.primos])
  return groups.sort((a, b) =>
    sortGroups && sortBy !== 'game'
      ? Number(a.done === a.quests.length) - Number(b.done === b.quests.length) || cmp(a, b) || gameOrder(a, b)
      : gameOrder(a, b)
  )
}

/** Names the game gives no list for. */
const KNOWN_ITEMS: Record<number, string> = { 101: 'EXP de personnage', 102: 'EXP d’aventure', 201: 'Primogemme', 202: 'Mora' }

function RewardTile({
  id,
  count,
  icon,
  rank,
  state
}: {
  id: number
  count: number
  icon?: string
  rank?: number
  state: QuestsState
}) {
  const item = state.items[id]
  const avatar = icon?.match(/^UI_AvatarIcon_(.+)_Card$/)?.[1]
  const name = item ? cleanText(item.name) : (KNOWN_ITEMS[id] ?? (avatar ? `Personnage : ${avatar}` : icon?.includes('Recipe') ? 'Recette' : 'Objet de quête'))
  return (
    <span className={`quest-reward rarity-${rank ?? item?.rank ?? 1}`} title={`${name} ×${fmt(count)}`}>
      <img
        src={itemIconUrl(icon ?? item?.icon ?? `UI_ItemIcon_${id}`)}
        alt=""
        loading="lazy"
        onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
      />
      <span className="quest-reward__count">{fmt(count)}</span>
    </span>
  )
}

/** Minutes since a stopwatch started, refreshed every 20 s. */
function Elapsed({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20000)
    return () => clearInterval(t)
  }, [])
  return <>{formatDuration((now - start) / 1000)}</>
}

function QuestTime({ quest, state }: { quest: Quest; state: QuestsState }) {
  const s = state.stats(quest)
  const timer = state.timers[quest.id]
  const done = state.isDone(quest)
  if (s.fullSeconds === null) return null
  const spread = state.spread
  const range = (t: number): string => `${formatDuration(t * (1 - spread))} – ${formatDuration(t * (1 + spread))}`
  const partial = !done && s.seconds !== null && s.seconds < s.fullSeconds - 30
  return (
    <div className="quest-time">
      <ClockIcon />
      <div className="quest-time__text">
        <span className="quest-time__main">
          {done ? 'Durée estimée' : partial ? 'Reste environ' : 'Durée estimée'}{' '}
          <strong>~{formatDuration(done || !partial ? s.fullSeconds : (s.seconds ?? 0))}</strong>
        </span>
        <span className="quest-time__sub">
          {range(done || !partial ? s.fullSeconds : (s.seconds ?? 0))}
          {state.pace.samples > 0 ? ' · ajustée à ta vitesse' : ' · selon les dialogues et objectifs'}
        </span>
      </div>
      {!done &&
        (timer ? (
          <button
            className="quest-time__btn is-on"
            onClick={() => state.stopTimer(quest)}
            title="Arrêter sans enregistrer. Le chrono s'enregistre tout seul quand la quête est cochée comme faite."
          >
            ● <Elapsed start={timer.start} />
          </button>
        ) : (
          <button
            className="quest-time__btn"
            onClick={() => state.startTimer(quest)}
            title="Chronomètre ta quête : à la fin, ton temps réel ajuste toutes les estimations à ta vitesse."
          >
            Lancer le chrono
          </button>
        ))}
    </div>
  )
}

function QuestDetail({
  quest,
  state,
  parts,
  onOpen,
  onBack,
  onLocate,
  onStory
}: {
  quest: Quest
  state: QuestsState
  /** Every part of its series, in order (just itself when alone). */
  parts: Quest[]
  onOpen: (id: number) => void
  onBack: () => void
  onLocate: (q: Quest) => void
  onStory: () => void
}) {
  const index = parts.findIndex((p) => p.id === quest.id)
  const prev = index > 0 ? parts[index - 1] : null
  const next = index >= 0 && index < parts.length - 1 ? parts[index + 1] : null
  const steps = state.details[quest.id]?.steps
  const done = state.isDone(quest)
  const stepsDone = steps?.filter((s) => state.isStepDone(s.id)).length ?? 0
  const total = useMemo(() => {
    const m = new Map<number, number>()
    const look = new Map<number, { icon?: string; rank?: number }>()
    for (const s of steps ?? [])
      for (const [id, n, icon, rank] of s.rewards) {
        m.set(id, (m.get(id) ?? 0) + n)
        look.set(id, { icon, rank })
      }
    // Primogems first, then Mora, then the rest by rarity.
    const rank = (id: number): number => (id === PRIMOGEM_ID ? -100 : id === 202 ? -99 : -(look.get(id)?.rank ?? state.items[id]?.rank ?? 0))
    return [...m]
      .sort((a, b) => rank(a[0]) - rank(b[0]))
      .map(([id, n]) => ({ id, n, ...look.get(id) }))
  }, [steps, state.items])
  const chapter = cleanText(quest.chapter)
  const head: ReactNode[] = [typeLabel(quest.type), chapter && chapter !== quest.name ? chapter : null, quest.region && `${quest.region}${quest.regionGuessed ? ' (estimée)' : ''}`]

  return (
    <div className={`quest-detail quest-detail--${quest.type}`}>
      <button className="link-btn prefarm-detail__back" onClick={onBack}>
        ‹ Toutes les quêtes
      </button>

      <div className="quest-detail__head">
        {quest.icon ? (
          <img className="quest-detail__icon" src={chapterIconUrl(quest.icon)} alt="" />
        ) : (
          <span className={`quest-detail__icon quest-detail__icon--empty quest-dot--${quest.type}`} aria-hidden="true" />
        )}
        <div className="quest-detail__title">
          <span className="quest-detail__meta">{head.filter(Boolean).join(' · ')}</span>
          <h3 className="quest-detail__name">{quest.name}</h3>
          {quest.type === 'lq' && quest.group && <span className="quest-detail__meta">Personnage : {cleanText(quest.group)}</span>}
        </div>
      </div>

      {parts.length > 1 && (
        <div className="quest-seriesnav">
          <button className="link-btn" disabled={!prev} onClick={() => prev && onOpen(prev.id)}>
            ‹ Précédente
          </button>
          <span className="quest-seriesnav__label">
            {quest.series} · Partie {index + 1}/{parts.length}
            <span className="quest-seriesnav__done">
              {parts.filter(state.isDone).length}/{parts.length} faites
            </span>
          </span>
          <button className="link-btn" disabled={!next} onClick={() => next && onOpen(next.id)}>
            Suivante ›
          </button>
        </div>
      )}

      <QuestTime quest={quest} state={state} />

      <div className="quest-detail__actions">
        <button className="outline-btn" onClick={onStory}>
          Lire l’histoire
        </button>
        <button className="ghost-btn" onClick={() => state.toggleQuest(quest)}>
          {done ? '✓ Faite — annuler' : 'Marquer comme faite'}
        </button>
        {quest.pointIds.length > 0 && (
          <button className="ghost-btn" onClick={() => onLocate(quest)}>
            <PinIcon /> Voir le départ
          </button>
        )}
        <button
          className="ghost-btn"
          onClick={() => void window.api.openWiki(wikiUrl(quest.route))}
          title="Ouvre la page de la quête sur le wiki Genshin (en anglais) : soluce, énigmes, dialogues"
        >
          Guide complet ↗
        </button>
      </div>
      {quest.pointIds.length === 0 && (
        <p className="quest-detail__note">
          Départ non indiqué sur la carte HoYoLAB : le guide en ligne dit où la lancer.
        </p>
      )}

      {total.length > 0 && (
        <>
          <span className="prefarm-detail__section">Récompenses</span>
          <div className="quest-rewards">
            {total.map((r) => (
              <RewardTile key={r.id} id={r.id} count={r.n} icon={r.icon} rank={r.rank} state={state} />
            ))}
          </div>
        </>
      )}

      <span className="prefarm-detail__section quest-detail__steps-title">
        Étapes
        {steps && steps.length > 0 && (
          <span className="quest-detail__steps-count">
            {stepsDone}/{steps.length}
          </span>
        )}
      </span>
      {!steps ? (
        <p className="empty-note">
          {state.syncing ? 'Récupération des étapes…' : 'Étapes indisponibles pour le moment (Project Amber injoignable).'}
        </p>
      ) : steps.length === 0 ? (
        <p className="empty-note">Pas d’étape détaillée pour cette quête.</p>
      ) : (
        <ol className="quest-steps">
          {steps.map((s, i) => {
            const sDone = state.isStepDone(s.id)
            return (
              <li key={s.id} className={`quest-step${sDone ? ' is-done' : ''}`}>
                <Check
                  checked={sDone}
                  onChange={() => state.toggleStep(quest, s.id)}
                  label={`Étape faite : ${cleanText(s.title) || i + 1}`}
                />
                <div className="quest-step__body">
                  <span className="quest-step__title">
                    <span className="quest-step__num">{i + 1}</span>
                    {cleanText(s.title) || quest.name}
                  </span>
                  {cleanText(s.description) && <p className="quest-step__desc">{cleanText(s.description)}</p>}
                  {s.npcs.length > 0 && (
                    <span className="quest-step__npcs">Avec {[...new Set(s.npcs.map(cleanText))].join(', ')}</span>
                  )}
                  {s.rewards.length > 0 && (
                    <div className="quest-step__rewards">
                      {s.rewards.map(([id, n, icon, rank]) => (
                        <RewardTile key={id} id={id} count={n} icon={icon} rank={rank} state={state} />
                      ))}
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
