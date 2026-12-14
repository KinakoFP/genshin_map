import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { QuestType } from '../../../shared/questTypes'
import type { QuestsState } from '../hooks/useQuests'
import { usePersistentState } from '../hooks/usePersistentState'
import {
  PRIMOGEM_ID,
  QUEST_TYPES,
  chapterIconUrl,
  cleanText,
  itemIconUrl,
  norm,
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
      <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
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
  const { quests, details, status, isDone, isStepDone, sync } = state
  const [query, setQuery] = useState('')
  const [types, setTypes] = usePersistentState<QuestType[]>('questTypes', DEFAULT_TYPES)
  const [region, setRegion] = usePersistentState<string>('questRegion', '')
  const [hideDone, setHideDone] = usePersistentState('questHideDone', false)
  const [openSections, setOpenSections] = useState<Set<string>>(new Set())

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
    () => [...new Set(quests.map((q) => q.region).filter((r): r is string => !!r))].sort((a, b) => a.localeCompare(b)),
    [quests]
  )

  const q = norm(query)
  const filtered = useMemo(
    () =>
      quests.filter(
        (x) =>
          types.includes(x.type) &&
          (!region || x.region === region) &&
          (!hideDone || !isDone(x)) &&
          (!q || norm(`${x.name} ${x.chapter ?? ''} ${x.section} ${x.route}`).includes(q))
      ),
    [quests, types, region, hideDone, isDone, q]
  )
  useEffect(() => onVisibleChange(filtered), [filtered, onVisibleChange])

  // Sections in the order the game lists them: by type, then first quest id.
  const sections = useMemo(() => {
    const m = new Map<string, { key: string; type: QuestType; title: string; quests: Quest[] }>()
    for (const x of filtered) {
      const key = `${x.type}:${x.section}`
      const s = m.get(key) ?? { key, type: x.type, title: x.section, quests: [] }
      s.quests.push(x)
      m.set(key, s)
    }
    const order = QUEST_TYPES.map((t) => t.type)
    // World/other quests: nations in game order, then series, then the rest.
    const rank = (s: { type: QuestType; title: string }): number => {
      if (s.type !== 'wq' && s.type !== 'iq') return 0
      const r = REGION_ORDER.indexOf(s.title)
      if (r >= 0) return r
      return LEFTOVER.includes(s.title) ? 200 : 100
    }
    return [...m.values()].sort(
      (a, b) =>
        order.indexOf(a.type) - order.indexOf(b.type) ||
        rank(a) - rank(b) ||
        (rank(a) === 100 ? a.title.localeCompare(b.title) : a.quests[0].id - b.quests[0].id)
    )
  }, [filtered])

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

  const open = openId !== null ? quests.find((x) => x.id === openId) : undefined
  if (open) return <QuestDetail quest={open} state={state} onBack={() => onOpen(null)} onLocate={onLocate} />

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
        <div className="quest-summary__primos" title="Primogemmes des quêtes pas encore faites (filtres actuels)">
          <PrimoIcon size={16} />
          <span>
            <strong>{fmt(primos)}</strong> primogemmes encore à gagner
          </span>
        </div>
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
            placeholder="Rechercher une quête, un perso, une région…"
            aria-label="Rechercher une quête"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="quest-tools__row">
          <select
            className="quest-select"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            aria-label="Région"
          >
            <option value="">Toutes les régions</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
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
      </div>

      {sections.length === 0 && <p className="empty-note">Aucune quête ne correspond.</p>}
      {sections.map((s) => {
        const done = s.quests.filter(isDone).length
        const expanded = searching || openSections.has(s.key) || sections.length === 1
        return (
          <section key={s.key} className={`quest-section${expanded ? ' is-open' : ''}`}>
            <button className="quest-section__head" onClick={() => toggleSection(s.key)} aria-expanded={expanded}>
              <span className={`quest-dot quest-dot--${s.type}`} aria-hidden="true" />
              <span className="quest-section__title">{s.title}</span>
              <span className="quest-section__count">
                {done}/{s.quests.length}
              </span>
              <svg className="quest-section__chev" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
            <Progress done={done} total={s.quests.length} />
            {expanded && (
              <ul className="quest-list">
                {s.quests.map((x) => (
                  <QuestRow key={x.id} quest={x} state={state} onOpen={() => onOpen(x.id)} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function QuestRow({ quest, state, onOpen }: { quest: Quest; state: QuestsState; onOpen: () => void }) {
  const done = state.isDone(quest)
  const steps = state.details[quest.id]?.steps
  const stepsDone = steps?.filter((s) => state.isStepDone(s.id)).length ?? 0
  const primos = steps?.reduce((n, s) => n + (s.rewards.find(([id]) => id === PRIMOGEM_ID)?.[1] ?? 0), 0) ?? 0
  const chapter = cleanText(quest.chapter)
  const sub = [
    chapter && chapter !== quest.name ? chapter.split(' - ').slice(1).join(' - ') || chapter : '',
    steps && steps.length > 1 ? `${stepsDone}/${steps.length} étapes` : ''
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
        {primos > 0 && (
          <span className="quest-row__primos">
            <PrimoIcon size={12} />
            {primos}
          </span>
        )}
      </span>
    </li>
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

function QuestDetail({
  quest,
  state,
  onBack,
  onLocate
}: {
  quest: Quest
  state: QuestsState
  onBack: () => void
  onLocate: (q: Quest) => void
}) {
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

      <div className="quest-detail__actions">
        <button className={done ? 'ghost-btn' : 'outline-btn'} onClick={() => state.toggleQuest(quest)}>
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
