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
  type CostEntry,
  type CostCategory
} from '../lib/characterCost'
import { elementColor as getElementColor } from '../lib/elements'

const TALENT_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

const CATEGORY_LABEL: Record<CostCategory, string> = {
  mora: 'Mora',
  'ascension-gem': "Gemmes d'élévation",
  'local-specialty': 'Spécialité régionale',
  'common-material': 'Matériau commun',
  'boss-material': 'Matériau de boss',
  'talent-book': 'Livres de talent',
  crown: 'Couronne de perspicacité',
  other: 'Autres'
}

/** Order groups appear in within a section — mora is rendered separately as a hero row. */
const GROUP_ORDER: CostCategory[] = [
  'ascension-gem',
  'local-specialty',
  'common-material',
  'boss-material',
  'talent-book',
  'crown',
  'other'
]

function groupByCategory(items: CostEntry[]): {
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

function ItemIcon({ id, name, rarity }: { id: number; name: string; rarity: number | null }) {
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

function CostRow({ item }: { item: CostEntry }) {
  return (
    <li className="calc-list__row">
      <ItemIcon id={item.id} name={item.name} rarity={item.rarity} />
      <span className="calc-list__name">{item.name}</span>
      <span className="calc-list__count">{item.count.toLocaleString('fr-FR')}</span>
    </li>
  )
}

function MoraRow({ item }: { item: CostEntry | null }) {
  if (!item) return null
  return (
    <div className="calc-mora">
      <span className="calc-mora__label">Mora</span>
      <span className="calc-mora__count">{item.count.toLocaleString('fr-FR')}</span>
    </div>
  )
}

function GroupedCostList({ items }: { items: CostEntry[] }) {
  const { mora, groups } = useMemo(() => groupByCategory(items), [items])
  if (items.length === 0)
    return (
      <div className="calc__scroll">
        <p className="empty-note">Rien à farmer sur cette plage.</p>
      </div>
    )
  return (
    <>
      <div className="calc__scroll">
        {groups.map(([cat, entries]) => (
          <div className="calc-group" key={cat}>
            <span className="calc-group__label">{CATEGORY_LABEL[cat]}</span>
            <ul className="calc-list">
              {entries.map((item) => (
                <CostRow key={item.id} item={item} />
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

type CalcView = 'total' | 'ascension' | 'talent'

/**
 * Character-mode body of the sidebar (see CategorySidebar.tsx): level ranges
 * on top, then one cost list switchable between the full total and either
 * half. CharacterPicker's trigger above already shows who is selected and
 * carries the "leave" action.
 */
export function AscensionCalculator({ character }: { character: CharacterEntry }) {
  const dataVersion = useCharacterDataVersion()
  const record = useMemo(() => CHARACTER_COSTS[character.name], [character.name, dataVersion])
  const elementColor = getElementColor(character.element)
  const [ascendFrom, setAscendFrom] = useState(1)
  const [ascendTo, setAscendTo] = useState(90)
  const [talentFrom, setTalentFrom] = useState(1)
  const [talentTo, setTalentTo] = useState(10)
  const [view, setView] = useState<CalcView>('total')

  const ascensionCost = useMemo(
    () =>
      record?.ascension && ascendTo > ascendFrom ? sumAscensionByLevel(record.ascension, ascendFrom, ascendTo) : [],
    [record, ascendFrom, ascendTo]
  )
  // All 3 talents share the same book series / boss material / Mora cost per
  // level — a single talent's sum ×3 is the real total for maxing all three.
  const talentCost = useMemo(() => {
    if (!record?.talent || talentTo <= talentFrom) return []
    const single = sumTalent(record.talent, talentFrom, talentTo)
    return single.map((entry) => ({ ...entry, count: entry.count * 3 }))
  }, [record, talentFrom, talentTo])
  const total = useMemo(() => mergeCosts(ascensionCost, talentCost), [ascensionCost, talentCost])
  const shown = view === 'total' ? total : view === 'ascension' ? ascensionCost : talentCost

  if (!record) {
    return <p className="empty-note">Aucune donnée de coût pour ce personnage.</p>
  }

  return (
    <div className="calc" style={{ '--element-color': elementColor } as CSSProperties}>
      <div className="calc__ranges">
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
            <span className="calc-levelrange__label">Aptitudes, ×3</span>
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
      </div>

      <div className="text-tabs" role="tablist" aria-label="Coûts affichés">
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
      </div>

      <GroupedCostList items={shown} />
    </div>
  )
}
