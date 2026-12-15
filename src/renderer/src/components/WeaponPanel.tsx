import { MoraIcon } from './MoraIcon'
import { useMemo, useState, type CSSProperties } from 'react'
import type { CharacterEntry } from '../data/charactersData'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import { WEAPONS, useCharacterDataVersion } from '../data/characterStore'
import { ASCEND_LEVEL_THRESHOLDS } from '../lib/characterCost'
import {
  defaultWeaponPlan,
  findWeapon,
  saveStandalonePlan,
  saveWeaponPlan,
  savedWeaponPlan,
  standalonePlan,
  signatureWeapon,
  weaponCost,
  weaponMaxLevel,
  useWeaponPlansVersion,
  type WeaponPlan
} from '../lib/weaponCost'
import { getWeaponMaterialDays } from '../lib/domainToday'
import { CharacterAvatar } from './CharacterAvatar'
import { WeaponPicker } from './WeaponPicker'
import { elementColor } from '../lib/elements'
import { weaponTypeShort } from '../lib/weaponTypes'
import type { WeaponEntry } from '../../../shared/characterTypes'
import { CostTile, useFarmLinks, type FarmContext } from './AscensionCalculator'
import { usePersistentState } from '../hooks/usePersistentState'

interface FarmProps {
  labelTree: MapLabelNode[]
  collected: Set<number>
  globalPointsByLabel: Map<number, GlobalPoint[]>
  routeLabelIds: number[]
  onStartFarmRoute: (labelIds: number[], targets: Record<number, number>) => void
}

const LEVEL_STEPS = [1, ...ASCEND_LEVEL_THRESHOLDS, 90]

function WeaponIcon({ icon, name, rarity }: { icon: string | null | undefined; name: string; rarity: number }) {
  const [failed, setFailed] = useState(false)
  const style = { '--rarity-color': `var(--rarity-${rarity})` } as CSSProperties
  if (!icon || failed)
    return (
      <span className="weapon-card__icon weapon-card__icon--fallback" style={style}>
        {name.charAt(0)}
      </span>
    )
  return (
    <img
      className="weapon-card__icon"
      style={style}
      src={icon}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}

/**
 * A weapon plan's level range and ascension materials as tiles: enemy
 * drops start a route, domain materials show their days.
 */
function WeaponCost({
  plan,
  onRange,
  farm,
  expanded
}: {
  plan: WeaponPlan
  onRange: (from: number, to: number) => void
  farm: FarmProps
  /** Collapsed: one summary line instead of the range and the tiles. */
  expanded: boolean
}) {
  const weapon = findWeapon(plan.weapon)
  const max = weaponMaxLevel(weapon)
  const cost = useMemo(() => weaponCost(plan), [plan.weapon, plan.from, plan.to]) // eslint-disable-line react-hooks/exhaustive-deps
  const items = cost.filter((c) => c.name !== 'Mora')
  const mora = cost.find((c) => c.name === 'Mora')
  const links = useFarmLinks(items, farm.labelTree, farm.globalPointsByLabel, farm.collected)
  const context: FarmContext = { links, routeLabelIds: farm.routeLabelIds, onStart: farm.onStartFarmRoute }
  const days = weapon ? getWeaponMaterialDays(weapon.name) : null
  const setRange = onRange // eslint-disable-line prefer-destructuring
  if (!expanded) {
    return (
      <p className="weapon-card__summary">
        Nv. {plan.from} → {plan.to}
        {items.length > 0 ? ` · ${items.length} matériaux` : ' · rien à farmer'}
        {days?.today && ' · domaine ouvert'}
      </p>
    )
  }
  return (
    <>
      <div className="weapon-card__range">
        <span className="calc-levelrange__label">Niveau</span>
        <select
          aria-label="Niveau actuel de l'arme"
          value={plan.from}
          onChange={(e) => setRange(Number(e.target.value), plan.to)}
        >
          {LEVEL_STEPS.filter((l) => l < max).map((l) => (
            <option key={l} value={l} disabled={l >= plan.to}>
              Nv. {l}
            </option>
          ))}
        </select>
        <span className="calc-range__arrow">→</span>
        <select
          aria-label="Niveau visé de l'arme"
          value={plan.to}
          onChange={(e) => setRange(plan.from, Number(e.target.value))}
        >
          {LEVEL_STEPS.filter((l) => l > 1 && l <= max).map((l) => (
            <option key={l} value={l} disabled={l <= plan.from}>
              Nv. {l}
            </option>
          ))}
        </select>
      </div>
      {items.length > 0 ? (
        <div className="calc-tiles weapon-card__tiles">
          {items.map((item) => (
            <CostTile key={item.id} item={item} farm={context} />
          ))}
        </div>
      ) : (
        <p className="weapon-card__note">Rien à farmer sur cette plage.</p>
      )}
      <div className="weapon-card__foot">
        {days && days.labels.length > 0 && (
          <span className={`weapon-card__days${days.today ? ' is-today' : ''}`}>
            Domaine : {days.labels.join(', ')}
            {days.today && ' · ouvert aujourd’hui'}
          </span>
        )}
        {mora && (
          <span className="weapon-card__mora" title="Mora">
            <MoraIcon />
            {mora.count.toLocaleString('fr-FR')}
          </span>
        )}
      </div>
    </>
  )
}

/**
 * One team member's weapon: which one (the signature weapon is proposed
 * until the user decides), the level range, and its ascension materials as
 * tiles — enemy drops start a route, domain materials show their days.
 */
function WeaponCard({
  character,
  farm,
  expanded
}: {
  character: CharacterEntry
  farm: FarmProps
  expanded: boolean
}) {
  useCharacterDataVersion()
  const signature = signatureWeapon(character)
  useWeaponPlansVersion()
  const saved = savedWeaponPlan(character)
  const setSaved = (next: WeaponPlan): void => saveWeaponPlan(character, next)
  const plan = saved ?? defaultWeaponPlan(character)
  const weapon = findWeapon(plan.weapon)
  const proposed = !saved && !!signature

  const choices = useMemo(
    () => WEAPONS.filter((w) => !character.weaponType || w.type === character.weaponType),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [character.weaponType, WEAPONS.length]
  )

  const pick = (name: string): void => {
    const next = findWeapon(name)
    const top = weaponMaxLevel(next)
    setSaved({ weapon: next?.name ?? null, from: Math.min(plan.from, top - 1), to: top })
  }
  const setRange = (from: number, to: number): void => setSaved({ ...plan, from, to })

  return (
    <li className={`weapon-card${proposed ? ' is-proposed' : ''}`}>
      <div className="weapon-card__head">
        <span className="weapon-card__face" style={{ '--element-color': elementColor(character.element) } as CSSProperties}>
          <CharacterAvatar character={character} />
        </span>
        {weapon ? (
          <WeaponIcon icon={weapon.icon} name={weapon.name} rarity={weapon.rarity} />
        ) : (
          <span className="weapon-card__icon weapon-card__icon--empty" aria-hidden="true" />
        )}
        <label className="weapon-card__pick">
          <span className="weapon-card__who">
            {character.name}
            {character.weaponType && ` · ${weaponTypeShort(character.weaponType)}`}
            {weapon && weapon.name === signature?.name && <span className="weapon-card__sig">Signature</span>}
          </span>
          <span className="weapon-card__name">
            {weapon ? weapon.name : 'Aucune arme'}
            <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true">
              <path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </span>
          <select
            aria-label={`Arme de ${character.name}`}
            value={weapon?.name ?? ''}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">Aucune arme</option>
            {signature && <option value={signature.name}>★ {signature.name} (signature)</option>}
            {[5, 4, 3, 2, 1].map((rarity) => {
              const list = choices.filter((w) => w.rarity === rarity && w.name !== signature?.name)
              return list.length > 0 ? (
                <optgroup key={rarity} label={`${rarity}★`}>
                  {list.map((w) => (
                    <option key={w.name} value={w.name}>
                      {w.name}
                    </option>
                  ))}
                </optgroup>
              ) : null
            })}
          </select>
        </label>
      </div>

      {proposed && (
        <div className="weapon-card__proposal">
          <span>Arme signature proposée</span>
          <button className="link-btn" onClick={() => setSaved(plan)}>
            Garder
          </button>
          <button className="link-btn" onClick={() => setSaved({ ...plan, weapon: null })}>
            Ignorer
          </button>
        </div>
      )}

      {weapon && <WeaponCost plan={plan} onRange={setRange} farm={farm} expanded={expanded} />}
    </li>
  )
}

/**
 * Character mode: the team's weapons, in a column right next to the
 * sidebar. Each new member gets its signature weapon proposed.
 */
/** A weapon farmed on its own: its level range, and a way to stop farming it. */
function StandaloneWeaponCard({
  name,
  onRemove,
  farm,
  expanded
}: {
  name: string
  onRemove: () => void
  farm: FarmProps
  expanded: boolean
}) {
  useCharacterDataVersion()
  useWeaponPlansVersion()
  const weapon = findWeapon(name)
  const plan = standalonePlan(name)
  if (!weapon) return null
  return (
    <li className="weapon-card weapon-card--solo">
      <div className="weapon-card__head">
        <WeaponIcon icon={weapon.icon} name={weapon.name} rarity={weapon.rarity} />
        <span className="weapon-card__pick">
          <span className="weapon-card__who">
            {weapon.rarity}★ · {weaponTypeShort(weapon.type)}
          </span>
          <span className="weapon-card__name">{weapon.name}</span>
        </span>
        <button
          className="ghost-btn ghost-btn--sm weapon-card__remove"
          onClick={onRemove}
          title="Ne plus farmer cette arme"
          aria-label={`Ne plus farmer ${weapon.name}`}
        >
          <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true">
            <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <WeaponCost
        plan={plan}
        onRange={(from, to) => saveStandalonePlan(name, from, to)}
        farm={farm}
        expanded={expanded}
      />
    </li>
  )
}

/**
 * Farm mode: the team's weapons (signature proposed for each member) and
 * the weapons farmed on their own, in a column right next to the sidebar.
 */
export function WeaponPanel({
  team,
  weapons,
  onToggleWeapon,
  ...farm
}: {
  team: CharacterEntry[]
  /** Weapons farmed on their own, by name. */
  weapons: string[]
  onToggleWeapon: (weapon: WeaponEntry) => void
} & FarmProps) {
  // Compact by default: the panel sits over the map, and the weapon
  // materials already count in the calculator's Total and "Où farmer".
  const [expanded, setExpanded] = usePersistentState('weaponPanelExpanded', false)
  return (
    <section className={`weapon-panel${expanded ? '' : ' weapon-panel--compact'}`} aria-label="Armes">
      <div className="weapon-panel__head">
        <div className="weapon-panel__titles">
          <h2 className="farm-panel__title">Armes</h2>
          {expanded && <span className="farm-panel__sub">Matériaux d’élévation</span>}
        </div>
        <button
          className="link-btn weapon-panel__toggle"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          title={expanded ? 'Réduire pour voir la carte' : 'Afficher les matériaux'}
        >
          {expanded ? 'Réduire' : 'Matériaux'}
          <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true">
            <path
              d={expanded ? 'M2 6.5 L5 3.5 L8 6.5' : 'M2 3.5 L5 6.5 L8 3.5'}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <ul className="weapon-panel__list">
        {team.map((c) => (
          <WeaponCard key={c.name} character={c} farm={farm} expanded={expanded} />
        ))}
        {weapons.map((name) => (
          <StandaloneWeaponCard
            key={name}
            name={name}
            farm={farm}
            expanded={expanded}
            onRemove={() => {
              const weapon = findWeapon(name)
              if (weapon) onToggleWeapon(weapon)
            }}
          />
        ))}
      </ul>
      <div className="weapon-panel__foot">
        <WeaponPicker variant="add" selectedNames={weapons} onToggle={onToggleWeapon} />
      </div>
    </section>
  )
}
