import { MoraIcon } from './MoraIcon'
import { useMemo, useState, type CSSProperties } from 'react'
import type { CharacterEntry } from '../data/charactersData'
import { CHARACTER_COSTS, useCharacterDataVersion } from '../data/characterStore'
import {
  sumAscensionByLevel,
  sumTalent,
  mergeCosts,
  materialIconUrl,
  categorizeCost,
  ASCEND_LEVEL_THRESHOLDS,
  expBetween,
  expBooksFor,
  type CostEntry,
  type CostCategory
} from '../lib/characterCost'
import { elementColor as getElementColor } from '../lib/elements'
import { buildEnemyIndex, findEnemyForMaterial, findSpecialtyNode } from '../lib/farmSources'
import { WORLD_BOSS_NODE_ID } from '../lib/labelTreeTransform'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import { usePersistentState } from '../hooks/usePersistentState'
import { farmRouteFor, teamFullCost } from '../lib/farmRoute'
import { standaloneWeaponsCost, teamWeaponCost, useWeaponPlansVersion } from '../lib/weaponCost'
import { talentGuideFor, talentMultiplier, useTalentGuidesVersion, type TalentMode } from '../data/talentPriorityStore'
import { TALENT_LABEL, nameKey, pickBuild, type TalentGuide } from '../lib/talentPriority'
import { BuildGuide } from './BuildGuide'
import { TeamsGuide } from './TeamsGuide'
import { useBuildNames } from '../data/buildNamesStore'

const TALENT_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

export const CATEGORY_LABEL: Record<CostCategory, string> = {
  mora: 'Mora',
  'ascension-gem': "Gemmes d'élévation",
  'exp-book': 'EXP du personnage',
  'local-specialty': 'Spécialité régionale',
  'common-material': 'Matériau commun',
  'boss-material': 'Matériau de boss',
  'talent-book': 'Livres de talent',
  'weapon-material': "Matériaux d'arme (domaine)",
  crown: 'Couronne de perspicacité',
  other: 'Autres'
}

/** Order groups appear in within a section — mora is rendered separately as a hero row. */
const GROUP_ORDER: CostCategory[] = [
  'exp-book',
  'ascension-gem',
  'local-specialty',
  'common-material',
  'boss-material',
  'talent-book',
  'weapon-material',
  'crown',
  'other'
]

export function groupByCategory(items: CostEntry[]): {
  mora: CostEntry | null
  groups: Array<[CostCategory, CostEntry[]]>
} {
  const buckets = new Map<CostCategory, CostEntry[]>()
  let mora: CostEntry | null = null
  for (const item of items) {
    const cat = categorizeCost(item)
    if (cat === 'mora') {
      mora = item
      continue
    }
    const arr = buckets.get(cat)
    if (arr) arr.push(item)
    else buckets.set(cat, [item])
  }
  for (const arr of buckets.values()) arr.sort((a, b) => (a.rarity ?? 0) - (b.rarity ?? 0))
  const groups = GROUP_ORDER.filter((cat) => buckets.has(cat)).map(
    (cat) => [cat, buckets.get(cat)!] as [CostCategory, CostEntry[]]
  )
  return { mora, groups }
}

export function ItemIcon({ id, name, rarity }: { id: number; name: string; rarity: number | null }) {
  const [failed, setFailed] = useState(false)
  const style = {
    '--rarity-color': `var(--rarity-${rarity ?? 'none'})`
  } as CSSProperties
  if (failed)
    return (
      <span className="calc-icon calc-icon--fallback" style={style}>
        {name.charAt(0)}
      </span>
    )
  return (
    <img
      className="calc-icon"
      style={style}
      src={materialIconUrl(id)}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}

/** Where a material is farmed on the map, if anywhere. */
interface FarmLink {
  node: MapLabelNode
  /** Specialties only: 1 map point = 1 item, so the tour can stop at the count needed. */
  capped: boolean
  /** Points not yet marked collected, every map included. */
  available: number
}

export interface FarmContext {
  links: Map<string, FarmLink>
  routeLabelIds: number[]
  onStart: (labelIds: number[], targets: Record<number, number>) => void
}

export function CostRow({ item, farm }: { item: CostEntry; farm: FarmContext }) {
  const link = farm.links.get(item.name)
  const active = !!link && farm.routeLabelIds.length === 1 && farm.routeLabelIds[0] === link.node.id
  return (
    <li className="calc-list__row">
      <ItemIcon id={item.id} name={item.name} rarity={item.rarity} />
      <span className="calc-list__name">
        {item.name}
        {link?.capped && (
          <span className={`calc-list__avail${link.available < item.count ? ' is-short' : ''}`}>
            {link.available} dispo. sur la carte
          </span>
        )}
      </span>
      <span className="calc-list__count">{item.count.toLocaleString('fr-FR')}</span>
      {link ? (
        <button
          className={`ghost-btn ghost-btn--sm calc-list__route${active ? ' is-active' : ''}`}
          onClick={() => farm.onStart([link.node.id], link.capped ? { [link.node.id]: item.count } : {})}
          title={link.capped ? `Itinéraire jusqu’à ${item.count} ${link.node.name}` : `Itinéraire : ${link.node.name}`}
          aria-label={`Itinéraire pour ${item.name}`}
        >
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <circle cx="3.5" cy="12.5" r="1.5" fill="currentColor" />
            <circle cx="12.5" cy="3.5" r="1.5" fill="currentColor" />
            <path
              d="M3.5 12.5C7 12.5 5 3.5 12.5 3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeDasharray="1.6 1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ) : (
        <span className="calc-list__route-gap" />
      )}
    </li>
  )
}

/** Compact view: one tile per material, icon + quantity, the name in the tooltip. */
export function CostTile({ item, farm }: { item: CostEntry; farm: FarmContext }) {
  const link = farm.links.get(item.name)
  const active = !!link && farm.routeLabelIds.length === 1 && farm.routeLabelIds[0] === link.node.id
  const short = !!link?.capped && link.available < item.count
  const style = { '--rarity-color': `var(--rarity-${item.rarity ?? 'none'})` } as CSSProperties
  const body = (
    <>
      <ItemIcon id={item.id} name={item.name} rarity={item.rarity} />
      <span className="calc-tile__count">{formatCompact(item.count)}</span>
      {link && <span className={`calc-tile__mark${short ? ' is-short' : ''}`} aria-hidden="true" />}
    </>
  )
  const title = `${item.name} ×${item.count.toLocaleString('fr-FR')}${
    link ? (link.capped ? ` · ${link.available} dispo. sur la carte · clic : itinéraire` : ' · clic : itinéraire') : ''
  }`
  return link ? (
    <button
      className={`calc-tile calc-tile--route${active ? ' is-active' : ''}`}
      style={style}
      title={title}
      aria-label={title}
      onClick={() => farm.onStart([link.node.id], link.capped ? { [link.node.id]: item.count } : {})}
    >
      {body}
    </button>
  ) : (
    <span className="calc-tile" style={style} title={title}>
      {body}
    </span>
  )
}

/** 1 234 → "1 234", 12 500 → "12,5 k", 1 250 000 → "1,25 M". */
function formatCompact(n: number): string {
  if (n < 10000) return n.toLocaleString('fr-FR')
  if (n < 1e6) return `${(n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k`
  return `${(n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} M`
}

function MoraRow({ item }: { item: CostEntry | null }) {
  if (!item) return null
  return (
    <div className="calc-mora">
      <span className="calc-mora__label">
        <MoraIcon />
        Mora
      </span>
      <span className="calc-mora__count">{item.count.toLocaleString('fr-FR')}</span>
    </div>
  )
}

function GroupedCostList({ items, farm, compact }: { items: CostEntry[]; farm: FarmContext; compact: boolean }) {
  const { mora, groups } = useMemo(() => groupByCategory(items), [items])
  if (items.length === 0)
    return (
      <div className="calc__scroll">
        <p className="empty-note">Rien à farmer sur cette plage.</p>
      </div>
    )
  if (compact)
    return (
      <>
        <div className="calc__scroll calc__scroll--compact">
          {groups.map(([cat, entries]) => (
            <div className="calc-tiles" key={cat} role="group" aria-label={CATEGORY_LABEL[cat]}>
              {entries.map((item) => (
                <CostTile key={item.id} item={item} farm={farm} />
              ))}
            </div>
          ))}
        </div>
        <MoraRow item={mora} />
      </>
    )
  return (
    <>
      <div className="calc__scroll">
        {groups.map(([cat, entries]) => (
          <div className="calc-group" key={cat}>
            <span className="calc-group__label">{CATEGORY_LABEL[cat]}</span>
            <ul className="calc-list">
              {entries.map((item) => (
                <CostRow key={item.id} item={item} farm={farm} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <MoraRow item={mora} />
    </>
  )
}

function LevelRange({
  label,
  from,
  to,
  onFromChange,
  onToChange,
  min,
  max
}: {
  label: string
  from: number
  to: number
  onFromChange: (v: number) => void
  onToChange: (v: number) => void
  min: number
  max: number
}) {
  return (
    <div className="calc-levelrange">
      <div className="calc-levelrange__head">
        <span className="calc-levelrange__label">{label}</span>
        <span className="calc-levelrange__value">
          {from} → {to}
        </span>
      </div>
      <div className="calc-levelrange__sliders">
        <input
          type="range"
          className="fine-slider"
          min={min}
          max={max}
          value={from}
          onChange={(e) => onFromChange(Math.min(Number(e.target.value), to - 1))}
        />
        <input
          type="range"
          className="fine-slider"
          min={min}
          max={max}
          value={to}
          onChange={(e) => onToChange(Math.max(Number(e.target.value), from + 1))}
        />
      </div>
    </div>
  )
}

type CalcView = 'total' | 'ascension' | 'talent' | 'books' | 'build' | 'teams'

interface CalcLevelsState {
  ascendFrom: number
  ascendTo: number
  talentFrom: number
  talentTo: number
  /** Follow the community talent priority (default) or level all three. */
  talentMode?: TalentMode
  /** Which of the guide's roles to follow; unset = the one it recommends. */
  talentBuild?: number
}

/**
 * The talent order from the Genshin Impact Helper Team's sheet (fetched live,
 * see lib/talentPriority.ts), e.g. Nefer: Compétence, then Déchaînement,
 * Attaque normale not worth levelling. Following it drops the talents it
 * leaves out from every cost below.
 */
function TalentPriority({
  guide,
  mode,
  buildIndex,
  onModeChange,
  onBuildChange
}: {
  guide: TalentGuide
  mode: TalentMode
  buildIndex: number | undefined
  onModeChange: (mode: TalentMode) => void
  onBuildChange: (index: number) => void
}) {
  const build = pickBuild(guide, buildIndex)
  const skipped = (['normal', 'skill', 'burst'] as const).filter((t) => !build.order.some((o) => o.talent === t))
  const current = guide.builds.indexOf(build)
  return (
    <div className="talent-priority">
      <div className="talent-priority__head">
        <span className="calc-levelrange__label">Priorité des aptitudes</span>
        {guide.builds.length > 1 && (
          <select
            className="talent-priority__role"
            aria-label="Rôle suivi"
            value={current}
            onChange={(e) => onBuildChange(Number(e.target.value))}
          >
            {guide.builds.map((b, i) => (
              <option key={i} value={i}>
                {b.role}
                {b.recommended ? ' ✩' : ''}
              </option>
            ))}
          </select>
        )}
      </div>
      <ol className="talent-priority__order">
        {build.order.map((o, i) => (
          <li key={o.talent}>
            <span className="talent-priority__rank">{i > 0 && o.rank === build.order[i - 1].rank ? '≈' : o.rank}</span>
            {TALENT_LABEL[o.talent]}
          </li>
        ))}
        {skipped.map((t) => (
          <li key={t} className="is-skipped">
            <span className="talent-priority__rank">–</span>
            {TALENT_LABEL[t]}, pas prioritaire
          </li>
        ))}
      </ol>
      {skipped.length > 0 && (
        <div className="talent-priority__modes" role="radiogroup" aria-label="Aptitudes comptées">
          <button
            role="radio"
            aria-checked={mode === 'priority'}
            className={`region-chip${mode === 'priority' ? ' is-on' : ''}`}
            onClick={() => onModeChange('priority')}
          >
            Seulement les prioritaires
          </button>
          <button
            role="radio"
            aria-checked={mode === 'all'}
            className={`region-chip${mode === 'all' ? ' is-on' : ''}`}
            onClick={() => onModeChange('all')}
          >
            Les 3 aptitudes
          </button>
        </div>
      )}
      <p className="talent-priority__source">
        Genshin Impact Helper Team{guide.version ? `, version ${guide.version}` : ''}
        {build.note && <span title={build.note}> · note</span>}
      </p>
    </div>
  )
}

/** Talent level cap reached with each ascension phase (A1..A6): talents can't
 *  go past Nv. 2 before the first ascension, Nv. 10 needs the sixth. */
const TALENT_CAP_BY_PHASE = [2, 3, 4, 5, 6, 10]

/** Leveling from one ascension cap to the next (1→20, 20→40 … 80→90). */
interface ExpStep {
  fromLevel: number
  toLevel: number
  exp: number
  books: CostEntry[]
  mora: number
}

function expSchedule(ascendFrom: number, ascendTo: number): ExpStep[] {
  const bounds = [1, ...ASCEND_LEVEL_THRESHOLDS, 90]
  const steps: ExpStep[] = []
  for (let i = 0; i < bounds.length - 1; i++) {
    const lo = Math.max(bounds[i], ascendFrom)
    const hi = Math.min(bounds[i + 1], ascendTo)
    if (hi <= lo) continue
    const exp = expBetween(lo, hi)
    steps.push({ fromLevel: lo, toLevel: hi, exp, ...expBooksFor(exp) })
  }
  return steps
}

interface BookStep {
  /** Character level at which this ascension happens (20, 40, ... 80). */
  level: number
  fromTalent: number
  toTalent: number
  books: CostEntry[]
  inLevelRange: boolean
}

/**
 * Talent books needed at each ascension step: each ascension raises the talent
 * cap (see TALENT_CAP_BY_PHASE), so this is what to farm right after ascending
 * at that level to max all three talents up to the new cap — clipped to the
 * talent range chosen above. Books only (no mora, boss drops or crowns).
 */
function bookSchedule(
  talent: CostEntry[][],
  talentFrom: number,
  talentTo: number,
  ascendFrom: number,
  ascendTo: number,
  talentCount: number
): BookStep[] {
  const steps: BookStep[] = []
  let prevCap = 1
  ASCEND_LEVEL_THRESHOLDS.forEach((level, i) => {
    const cap = TALENT_CAP_BY_PHASE[i]
    const lo = Math.max(prevCap, talentFrom)
    const hi = Math.min(cap, talentTo)
    prevCap = cap
    if (hi <= lo) return
    const books = sumTalent(talent, lo, hi)
      .filter((e) => categorizeCost(e) === 'talent-book')
      .map((e) => ({ ...e, count: e.count * talentCount }))
      .sort((a, b) => (a.rarity ?? 0) - (b.rarity ?? 0))
    // An ascension "at level 20" happens on the way from below 20 to above it.
    steps.push({
      level,
      fromTalent: lo,
      toTalent: hi,
      books,
      inLevelRange: ascendFrom <= level && level < ascendTo
    })
  })
  return steps
}

function BookRows({ books }: { books: CostEntry[] }) {
  return (
    <ul className="calc-list">
      {books.map((b) => (
        <li key={b.id} className="calc-list__row">
          <ItemIcon id={b.id} name={b.name} rarity={b.rarity} />
          <span className="calc-list__name">{b.name}</span>
          <span className="calc-list__count">{b.count.toLocaleString('fr-FR')}</span>
        </li>
      ))}
    </ul>
  )
}

function BookSchedule({
  steps,
  expSteps,
  talentCount
}: {
  steps: BookStep[]
  expSteps: ExpStep[]
  talentCount: number
}) {
  if (steps.length === 0 && expSteps.length === 0)
    return (
      <div className="calc__scroll">
        <p className="empty-note">Aucun livre sur ces plages de niveau.</p>
      </div>
    )
  const totals = mergeCosts(...steps.map((s) => s.books)).sort((a, b) => (a.rarity ?? 0) - (b.rarity ?? 0))
  const expTotal = expSteps.reduce((sum, s) => sum + s.exp, 0)
  return (
    <div className="calc__scroll">
      {expSteps.length > 0 && (
        <>
          <span className="calc-group__label">EXP du personnage, par palier</span>
          <ol className="calc-books">
            {expSteps.map((step) => (
              <li key={step.fromLevel} className="calc-books__step is-in-range">
                <span className="calc-books__head">
                  <span className="calc-books__level">
                    Nv. {step.fromLevel} → {step.toLevel}
                  </span>
                  <span className="calc-books__talent">
                    {step.exp.toLocaleString('fr-FR')} EXP · {step.mora.toLocaleString('fr-FR')} Mora
                  </span>
                </span>
                <BookRows books={step.books} />
              </li>
            ))}
          </ol>
          {expSteps.length > 1 && (
            <div className="calc-group">
              <span className="calc-group__label">Total EXP · {expTotal.toLocaleString('fr-FR')}</span>
              <BookRows books={expBooksFor(expTotal).books} />
            </div>
          )}
        </>
      )}
      {steps.length > 0 && (
        <>
          <span className="calc-group__label">Livres d’aptitude, par élévation</span>
          <p className="calc-books__intro">
            Livres pour monter {talentCount === 1 ? 'l’aptitude prioritaire' : `les ${talentCount} aptitudes`} juste après chaque élévation (le niveau max des aptitudes augmente avec
            l’élévation).
          </p>
          <ol className="calc-books">
            {steps.map((step) => (
              <li key={step.level} className={`calc-books__step${step.inLevelRange ? ' is-in-range' : ''}`}>
                <span className="calc-books__head">
                  <span className="calc-books__level">Nv. {step.level}</span>
                  <span className="calc-books__talent">
                    Aptitudes Nv. {step.fromTalent} → {step.toTalent}
                  </span>
                </span>
                <ul className="calc-list">
                  {step.books.map((b) => (
                    <li key={b.id} className="calc-list__row">
                      <ItemIcon id={b.id} name={b.name} rarity={b.rarity} />
                      <span className="calc-list__name">{b.name}</span>
                      <span className="calc-list__count">{b.count}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </>
      )}
      {totals.length > 0 && (
        <div className="calc-group">
          <span className="calc-group__label">Total livres d’aptitude</span>
          <BookRows books={totals} />
        </div>
      )}
    </div>
  )
}

/**
 * Material name -> map label, by the same rules as the "Où farmer" panel
 * (lib/farmSources.ts). Gems, books and weekly-boss drops come from domains,
 * so they simply get no route button.
 */
export function useFarmLinks(
  items: CostEntry[],
  labelTree: MapLabelNode[],
  globalPointsByLabel: Map<number, GlobalPoint[]>,
  collected: Set<number>
): Map<string, FarmLink> {
  return useMemo(() => {
    const enemies = buildEnemyIndex(labelTree, [WORLD_BOSS_NODE_ID])
    const out = new Map<string, FarmLink>()
    for (const item of items) {
      const cat = categorizeCost(item)
      if (cat === 'mora' || cat === 'talent-book' || cat === 'crown' || cat === 'exp-book' || cat === 'weapon-material')
        continue
      const capped = cat === 'local-specialty'
      const node = capped ? findSpecialtyNode(item.name, labelTree) : findEnemyForMaterial(item.name, enemies)
      if (!node) continue
      const entries = globalPointsByLabel.get(node.id) ?? []
      const available = entries.filter(({ point }) => !collected.has(point.id)).length
      out.set(item.name, { node, capped, available })
    }
    return out
  }, [items, labelTree, globalPointsByLabel, collected])
}

/** "Specialty + world bosses" tour for a cost list — see lib/farmRoute.ts. */
function RouteAllButton({
  items,
  labelTree,
  routeLabelIds,
  onStart
}: {
  items: CostEntry[]
  labelTree: MapLabelNode[]
  routeLabelIds: number[]
  onStart: (labelIds: number[], targets: Record<number, number>) => void
}) {
  const route = useMemo(() => farmRouteFor(items, labelTree), [items, labelTree])
  if (route.labelIds.length === 0) return null
  const active =
    route.labelIds.length > 1 &&
    routeLabelIds.length === route.labelIds.length &&
    route.labelIds.every((id) => routeLabelIds.includes(id))
  return (
    <button
      className={`outline-btn calc__route-all${active ? ' is-active' : ''}`}
      onClick={() => onStart(route.labelIds, route.targets)}
      title="Un seul itinéraire optimisé : spécialités (jusqu’à la quantité requise) et boss de monde"
    >
      Itinéraire de farm : spécialités + boss
    </button>
  )
}

/** List ⇄ compact tiles switch, at the end of the cost tabs. */
export function CompactToggle({ compact, onToggle }: { compact: boolean; onToggle: () => void }) {
  const label = compact ? 'Affichage détaillé' : 'Affichage réduit'
  return (
    <button
      className={`ghost-btn ghost-btn--sm text-tabs__end calc__compact${compact ? ' is-on' : ''}`}
      onClick={onToggle}
      title={label}
      aria-label={label}
      aria-pressed={compact}
    >
      {compact ? (
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <path d="M5.5 4h8M5.5 8h8M5.5 12h8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="2.5" cy="4" r="1" fill="currentColor" />
          <circle cx="2.5" cy="8" r="1" fill="currentColor" />
          <circle cx="2.5" cy="12" r="1" fill="currentColor" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <rect x="9" y="9" width="4.5" height="4.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      )}
    </button>
  )
}

/**
 * Team view ("Tous"): every selected character's full cost — each at the
 * levels set in their own calculator — summed into one list, plus a single
 * route through all their specialties and world bosses.
 */
export function TeamCalculator({
  characters,
  weapons,
  labelTree,
  collected,
  globalPointsByLabel,
  routeLabelIds,
  onStartFarmRoute,
  compact,
  onToggleCompact
}: {
  characters: CharacterEntry[]
  /** Weapons farmed on their own; the members' own weapons count too. */
  weapons: string[]
  labelTree: MapLabelNode[]
  collected: Set<number>
  globalPointsByLabel: Map<number, GlobalPoint[]>
  routeLabelIds: number[]
  onStartFarmRoute: (labelIds: number[], targets: Record<number, number>) => void
  compact: boolean
  onToggleCompact: () => void
}) {
  const dataVersion = useCharacterDataVersion()
  const guidesVersion = useTalentGuidesVersion()
  const plansVersion = useWeaponPlansVersion()
  const names = [...characters.map((c) => c.name), ...weapons].join('|')
  const total = useMemo(
    () => mergeCosts(teamFullCost(characters), teamWeaponCost(characters), standaloneWeaponsCost(weapons)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [names, dataVersion, guidesVersion, plansVersion]
  )
  const links = useFarmLinks(total, labelTree, globalPointsByLabel, collected)
  const farm: FarmContext = { links, routeLabelIds, onStart: onStartFarmRoute }
  return (
    <div className="calc">
      <div className="text-tabs" role="tablist" aria-label="Coûts affichés">
        <button role="tab" aria-selected className="text-tab is-active">
          {characters.length === 0 ? 'Total des armes' : 'Total, armes comprises'}
        </button>
        <CompactToggle compact={compact} onToggle={onToggleCompact} />
      </div>
      <GroupedCostList items={total} farm={farm} compact={compact} />
      <RouteAllButton items={total} labelTree={labelTree} routeLabelIds={routeLabelIds} onStart={onStartFarmRoute} />
    </div>
  )
}

/**
 * Character-mode body of the sidebar (see CategorySidebar.tsx): level ranges
 * on top, then one cost list switchable between the full total and either
 * half. CharacterPicker's trigger above already shows who is selected and
 * carries the "leave" action.
 */
export function AscensionCalculator({
  character,
  labelTree,
  collected,
  globalPointsByLabel,
  routeLabelIds,
  onStartFarmRoute,
  compact,
  onToggleCompact
}: {
  character: CharacterEntry
  labelTree: MapLabelNode[]
  collected: Set<number>
  globalPointsByLabel: Map<number, GlobalPoint[]>
  routeLabelIds: number[]
  onStartFarmRoute: (labelIds: number[], targets: Record<number, number>) => void
  /** Tiles instead of rows, level ranges folded into one line. */
  compact: boolean
  onToggleCompact: () => void
}) {
  const dataVersion = useCharacterDataVersion()
  const record = useMemo(() => CHARACTER_COSTS[character.name], [character.name, dataVersion])
  const elementColor = getElementColor(character.element)
  // Remembered per character (the component is keyed by name in CategorySidebar).
  const [levels, setLevels] = usePersistentState<CalcLevelsState>(`calc:${character.name}`, {
    ascendFrom: 1,
    ascendTo: 90,
    talentFrom: 1,
    talentTo: 10
  })
  const { ascendFrom, ascendTo, talentFrom, talentTo } = levels
  const setLevel = (key: 'ascendFrom' | 'ascendTo' | 'talentFrom' | 'talentTo') => (v: number) =>
    setLevels((cur) => ({ ...cur, [key]: v }))
  // Community talent priority (lib/talentPriority.ts): level only the talents it lists.
  const guidesVersion = useTalentGuidesVersion()
  const guide = useMemo(() => talentGuideFor(character), [character, guidesVersion])
  const { count: talentCount } = talentMultiplier(character, levels)
  const names = useBuildNames()
  const buildElement = useMemo(() => {
    const id = names && character.nameEn ? names.avatarByEn.get(nameKey(character.nameEn)) : undefined
    return id ? names?.names.avatars[id]?.element : undefined
  }, [names, character.nameEn])
  const setAscendFrom = setLevel('ascendFrom')
  const setAscendTo = setLevel('ascendTo')
  const setTalentFrom = setLevel('talentFrom')
  const setTalentTo = setLevel('talentTo')
  const [view, setView] = useState<CalcView>('total')
  const [rangesOpen, setRangesOpen] = useState(false)

  // Ascension materials + the EXP books (and their Mora) to level through the range.
  const ascensionCost = useMemo(() => {
    if (!record?.ascension || ascendTo <= ascendFrom) return []
    const { books, mora } = expBooksFor(expBetween(ascendFrom, ascendTo))
    const levelMora: CostEntry = {
      id: 202,
      name: 'Mora',
      count: mora,
      rarity: null,
      typeText: 'Monnaie'
    }
    return mergeCosts(sumAscensionByLevel(record.ascension, ascendFrom, ascendTo), books, [levelMora])
  }, [record, ascendFrom, ascendTo])
  // All 3 talents share the same book series / boss material / Mora cost per
  // level — a single talent's sum × the number of talents levelled is the total.
  const talentCost = useMemo(() => {
    if (!record?.talent || talentTo <= talentFrom) return []
    const single = sumTalent(record.talent, talentFrom, talentTo)
    return single.map((entry) => ({ ...entry, count: entry.count * talentCount }))
  }, [record, talentFrom, talentTo, talentCount])
  const total = useMemo(() => mergeCosts(ascensionCost, talentCost), [ascensionCost, talentCost])
  const shown = view === 'total' ? total : view === 'ascension' ? ascensionCost : talentCost
  const expSteps = useMemo(
    () => (record?.ascension ? expSchedule(ascendFrom, ascendTo) : []),
    [record, ascendFrom, ascendTo]
  )
  const books = useMemo(
    () =>
      record?.talent ? bookSchedule(record.talent, talentFrom, talentTo, ascendFrom, ascendTo, talentCount) : [],
    [record, talentFrom, talentTo, ascendFrom, ascendTo, talentCount]
  )

  const links = useFarmLinks(total, labelTree, globalPointsByLabel, collected)
  const farm: FarmContext = { links, routeLabelIds, onStart: onStartFarmRoute }

  if (!record) {
    return <p className="empty-note">Aucune donnée de coût pour ce personnage.</p>
  }

  return (
    <div className="calc" style={{ '--element-color': elementColor } as CSSProperties}>
      {compact && !rangesOpen ? (
        <button className="calc-ranges-summary" onClick={() => setRangesOpen(true)} title="Modifier les niveaux">
          <span>
            {record.ascension && (
              <>
                Nv. {ascendFrom} → {ascendTo}
              </>
            )}
            {record.ascension && record.talent && <span className="calc-ranges-summary__sep"> · </span>}
            {record.talent && (
              <>
                Aptitudes {talentFrom} → {talentTo}
                {talentCount < 3 && ` (${talentCount} sur 3)`}
              </>
            )}
          </span>
          <span className="calc-ranges-summary__edit">Modifier</span>
        </button>
      ) : (
      <div className="calc__ranges">
        {compact && (
          <button className="link-btn calc__ranges-close" onClick={() => setRangesOpen(false)}>
            Replier
          </button>
        )}
        {record.ascension ? (
          <div>
            <LevelRange
              label="Niveau"
              from={ascendFrom}
              to={ascendTo}
              onFromChange={setAscendFrom}
              onToChange={setAscendTo}
              min={1}
              max={90}
            />
            <div className="calc-ticks">
              {[1, ...ASCEND_LEVEL_THRESHOLDS, 90].map((lvl) => (
                <span key={lvl}>{lvl}</span>
              ))}
            </div>
          </div>
        ) : (
          <p className="empty-note">Ascension indisponible pour ce personnage.</p>
        )}

        {record.talent ? (
          <div className="calc-range">
            <span className="calc-levelrange__label">Aptitudes, ×{talentCount}</span>
            <select
              aria-label="Niveau de talent de départ"
              value={talentFrom}
              onChange={(e) => setTalentFrom(Number(e.target.value))}
            >
              {TALENT_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl} disabled={lvl >= talentTo}>
                  Nv. {lvl}
                </option>
              ))}
            </select>
            <span className="calc-range__arrow">→</span>
            <select
              aria-label="Niveau de talent visé"
              value={talentTo}
              onChange={(e) => setTalentTo(Number(e.target.value))}
            >
              {TALENT_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl} disabled={lvl <= talentFrom}>
                  Nv. {lvl}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="empty-note">Talents indisponibles pour le·la Voyageur·se (dépend de l'élément débloqué).</p>
        )}
        {record.talent && guide && (
          <TalentPriority
            guide={guide}
            mode={levels.talentMode ?? 'priority'}
            buildIndex={levels.talentBuild}
            onModeChange={(talentMode) => setLevels((cur) => ({ ...cur, talentMode }))}
            onBuildChange={(talentBuild) => setLevels((cur) => ({ ...cur, talentBuild }))}
          />
        )}
      </div>
      )}

      <div className="text-tabs text-tabs--dense" role="tablist" aria-label="Coûts affichés">
        <button
          role="tab"
          aria-selected={view === 'total'}
          className={`text-tab${view === 'total' ? ' is-active' : ''}`}
          onClick={() => setView('total')}
        >
          Total
        </button>
        <button
          role="tab"
          aria-selected={view === 'ascension'}
          className={`text-tab${view === 'ascension' ? ' is-active' : ''}`}
          onClick={() => setView('ascension')}
        >
          Ascension
        </button>
        <button
          role="tab"
          aria-selected={view === 'talent'}
          className={`text-tab${view === 'talent' ? ' is-active' : ''}`}
          onClick={() => setView('talent')}
        >
          Aptitudes
        </button>
        {(record.talent || record.ascension) && (
          <button
            role="tab"
            aria-selected={view === 'books'}
            className={`text-tab${view === 'books' ? ' is-active' : ''}`}
            onClick={() => setView('books')}
          >
            Livres
          </button>
        )}
        {guide && (
          <button
            role="tab"
            aria-selected={view === 'build'}
            className={`text-tab${view === 'build' ? ' is-active' : ''}`}
            onClick={() => setView('build')}
          >
            Build
          </button>
        )}
        {character.nameEn && (
          <button
            role="tab"
            aria-selected={view === 'teams'}
            className={`text-tab${view === 'teams' ? ' is-active' : ''}`}
            onClick={() => setView('teams')}
          >
            Équipes
          </button>
        )}
        <CompactToggle compact={compact} onToggle={onToggleCompact} />
      </div>

      {view === 'teams' ? (
        <div className="calc__scroll">
          <TeamsGuide nameEn={character.nameEn} />
        </div>
      ) : view === 'build' && guide ? (
        <div className="calc__scroll">
          <BuildGuide
            guide={guide}
            element={buildElement}
            buildIndex={levels.talentBuild}
            onBuildChange={(talentBuild) => setLevels((cur) => ({ ...cur, talentBuild }))}
          />
        </div>
      ) : view === 'books' ? (
        <BookSchedule steps={books} expSteps={expSteps} talentCount={talentCount} />
      ) : (
        <GroupedCostList items={shown} farm={farm} compact={compact} />
      )}
      {view !== 'books' && view !== 'build' && view !== 'teams' && (
        <RouteAllButton items={shown} labelTree={labelTree} routeLabelIds={routeLabelIds} onStart={onStartFarmRoute} />
      )}
    </div>
  )
}
