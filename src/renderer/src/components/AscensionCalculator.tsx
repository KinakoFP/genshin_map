import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { CharacterEntry } from '../data/charactersData'
import characterCostsRaw from '../data/characterCosts.json'
import {
  sumAscensionByLevel,
  sumTalent,
  mergeCosts,
  materialIconUrl,
  categorizeCost,
  ASCEND_LEVEL_THRESHOLDS,
  type CostEntry,
  type CostCategory,
  type CharacterCostRecord
} from '../lib/characterCost'
import { CharacterAvatar } from './CharacterAvatar'

const CHARACTER_COSTS = characterCostsRaw as Record<string, CharacterCostRecord>
const TALENT_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

const ELEMENT_COLOR: Record<string, string> = {
  Pyro: '#ef7a4b',
  Hydro: '#4cc2f1',
  Anémo: '#7ddcc0',
  Électro: '#c186e8',
  Dendro: '#a8c93a',
  Cryo: '#9fdcf0',
  Géo: '#e8c04c',
  Aucun: '#9a9186'
}

const CATEGORY_LABEL: Record<CostCategory, string> = {
  mora: 'Mora',
  'ascension-gem': "Gemmes d'élévation",
  'local-specialty': 'Spécialité régionale',
  'common-material': 'Matériau commun',
  'boss-material': 'Matériau de boss',
  'talent-book': 'Livres de talent',
  crown: "Couronne de perspicacité",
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

function groupByCategory(items: CostEntry[]): { mora: CostEntry | null; groups: Array<[CostCategory, CostEntry[]]> } {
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
  const groups = GROUP_ORDER.filter((cat) => buckets.has(cat)).map((cat) => [cat, buckets.get(cat)!] as [CostCategory, CostEntry[]])
  return { mora, groups }
}

function ItemIcon({ id, name, rarity }: { id: number; name: string; rarity: number | null }) {
  const [failed, setFailed] = useState(false)
  const style = { '--rarity-color': `var(--rarity-${rarity ?? 'none'})` } as CSSProperties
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
      <ItemIcon id={item.id} name={item.name} rarity={null} />
      <span className="calc-mora__label">Mora</span>
      <span className="calc-mora__count">{item.count.toLocaleString('fr-FR')}</span>
    </div>
  )
}

function GroupedCostList({ items }: { items: CostEntry[] }) {
  const { mora, groups } = useMemo(() => groupByCategory(items), [items])
  if (items.length === 0) return <p className="calc-empty">—</p>
  return (
    <div className="calc-groups">
      <MoraRow item={mora} />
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
          Nv. {from} → Nv. {to}
        </span>
      </div>
      <div className="calc-levelrange__sliders">
        <input
          type="range"
          className="teyvat-slider"
          min={min}
          max={max}
          value={from}
          onChange={(e) => onFromChange(Math.min(Number(e.target.value), to - 1))}
        />
        <input
          type="range"
          className="teyvat-slider"
          min={min}
          max={max}
          value={to}
          onChange={(e) => onToChange(Math.max(Number(e.target.value), from + 1))}
        />
      </div>
    </div>
  )
}

export function AscensionCalculator({ character, onClose }: { character: CharacterEntry; onClose: () => void }) {
  const record = CHARACTER_COSTS[character.name]
  const elementColor = ELEMENT_COLOR[character.element] ?? '#c9a15c'
  const [ascendFrom, setAscendFrom] = useState(1)
  const [ascendTo, setAscendTo] = useState(90)
  const [talentFrom, setTalentFrom] = useState(1)
  const [talentTo, setTalentTo] = useState(10)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const ascensionCost = useMemo(
    () => (record?.ascension && ascendTo > ascendFrom ? sumAscensionByLevel(record.ascension, ascendFrom, ascendTo) : []),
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

  return createPortal(
    <div className="calc-backdrop" onClick={onClose}>
      <div className="calc-modal" style={{ '--element-color': elementColor } as CSSProperties} onClick={(e) => e.stopPropagation()}>
        <div className="calc-modal__header">
          <span className="calc-modal__avatar">
            <CharacterAvatar character={character} />
          </span>
          <span className="calc-modal__meta">
            <span className="calc-modal__title">{character.name}</span>
            <span className="calc-modal__element">{character.element}</span>
          </span>
          <button className="calc-modal__close" onClick={onClose} title="Fermer">
            <svg viewBox="0 0 16 16" width="13" height="13">
              <path d="M3 3 L13 13 M13 3 L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {!record && <p className="calc-empty calc-empty--body">Aucune donnée de coût pour ce personnage.</p>}

        {record && (
          <div className="calc-modal__body">
            <section className="calc-section">
              <h3>Ascension</h3>
              {record.ascension ? (
                <>
                  <LevelRange
                    label="Niveau de personnage"
                    from={ascendFrom}
                    to={ascendTo}
                    onFromChange={setAscendFrom}
                    onToChange={setAscendTo}
                    min={1}
                    max={90}
                  />
                  <div className="calc-ticks">
                    {[1, ...ASCEND_LEVEL_THRESHOLDS, 90].map((lvl) => (
                      <span key={lvl} className="calc-ticks__mark">
                        {lvl}
                      </span>
                    ))}
                  </div>
                  <GroupedCostList items={ascensionCost} />
                </>
              ) : (
                <p className="calc-empty">Indisponible pour ce personnage.</p>
              )}
            </section>

            <section className="calc-section">
              <h3>Talents (×3)</h3>
              {!record.talent ? (
                <p className="calc-empty">Indisponible pour le·la Voyageur·se (dépend de l'élément débloqué).</p>
              ) : (
                <>
                  <div className="calc-range">
                    <select value={talentFrom} onChange={(e) => setTalentFrom(Number(e.target.value))}>
                      {TALENT_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl} disabled={lvl >= talentTo}>
                          Nv. {lvl}
                        </option>
                      ))}
                    </select>
                    <span className="calc-range__arrow">→</span>
                    <select value={talentTo} onChange={(e) => setTalentTo(Number(e.target.value))}>
                      {TALENT_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl} disabled={lvl <= talentFrom}>
                          Nv. {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <GroupedCostList items={talentCost} />
                </>
              )}
            </section>

            <section className="calc-section calc-section--total">
              <h3>Total</h3>
              <GroupedCostList items={total} />
            </section>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
