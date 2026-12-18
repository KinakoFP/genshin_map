import { useMemo, useState, type CSSProperties } from 'react'
import type { CostEntry } from '../../../shared/characterTypes'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import { useCharacterDataVersion } from '../data/characterStore'
import { UPCOMING_CHARACTERS, type UpcomingCharacter } from '../data/upcoming'
import { elementColor } from '../lib/elements'
import { farmRouteFor } from '../lib/farmRoute'
import { daysUntil, inCharacterData, prefarmMaterials, prefarmTotal, prefarmWeaponMaterials, type PrefarmMaterial } from '../lib/prefarm'
import { weaponTypeShort } from '../lib/weaponTypes'
import { usePersistentState } from '../hooks/usePersistentState'
import {
  CATEGORY_LABEL,
  CostRow,
  ItemIcon,
  groupByCategory,
  useFarmLinks,
  type FarmContext
} from './AscensionCalculator'

interface FarmProps {
  labelTree: MapLabelNode[]
  collected: Set<number>
  globalPointsByLabel: Map<number, GlobalPoint[]>
  routeLabelIds: number[]
  onStartFarmRoute: (labelIds: number[], targets: Record<number, number>) => void
  /** Adds these categories to the map. */
  onShowLabels: (labelIds: number[]) => void
}

function formatDate(release: string): string {
  return new Date(`${release}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
}

/** "dans 4 jours", "demain", "aujourd’hui", "sorti le 16 décembre". */
function releaseLabel(release: string | undefined): string | null {
  const days = daysUntil(release)
  if (days === null || !release) return null
  if (days > 1) return `dans ${days} jours`
  if (days === 1) return 'demain'
  if (days === 0) return 'aujourd’hui'
  return `sorti le ${formatDate(release)}`
}

function Portrait({ character, size }: { character: UpcomingCharacter; size: 'sm' | 'lg' }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={`avatar-tile prefarm-portrait prefarm-portrait--${size}`}>
      {!failed ? (
        <img src={character.icon} alt="" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <span className="weapon-tile__initial">{character.name.charAt(0)}</span>
      )}
    </span>
  )
}

function describe(character: UpcomingCharacter): string {
  return [character.element, `${character.rarity}★`, character.weaponType && weaponTypeShort(character.weaponType)]
    .filter(Boolean)
    .join(' · ')
}

/** Both material lists, with what can be farmed today. */
function usePrefarm(character: UpcomingCharacter) {
  const dataVersion = useCharacterDataVersion()
  return useMemo(() => {
    const own = prefarmMaterials(character)
    const weapon = prefarmWeaponMaterials(character)
    const available = [...own, ...weapon].filter((m) => m.available).map((m) => m.entry)
    const missing = [...own, ...weapon].filter((m) => !m.available).map((m) => m.entry)
    return { own, weapon, available, missing }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character, dataVersion])
}

/** One upcoming character in the list: opens its page. */
function PrefarmRow({
  character,
  onOpen,
  checked,
  onToggle
}: {
  character: UpcomingCharacter
  onOpen: () => void
  checked: boolean
  onToggle: () => void
}) {
  const { available, missing } = usePrefarm(character)
  const release = releaseLabel(character.release)
  return (
    <li className={`prefarm-item${checked ? ' is-checked' : ''}`}>
      <label className="check prefarm-item__check" title="Ajouter au total">
        <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Cocher ${character.name}`} />
        <span className="check__box" aria-hidden="true" />
      </label>
      <button
        className="prefarm-row"
        style={{ '--element-color': elementColor(character.element) } as CSSProperties}
        onClick={onOpen}
      >
        <Portrait character={character} size="sm" />
        <span className="prefarm-row__text">
          <span className="prefarm-row__name">{character.name}</span>
          <span className="prefarm-row__sub">
            <span className="team__dot" />
            {describe(character)}
          </span>
          <span className="prefarm-row__meta">
            {release && <span className="prefarm-row__release">{release}</span>}
            {available.length} matériau{available.length > 1 ? 'x' : ''}
            {missing.length > 0 && <span className="prefarm-row__missing">{missing.length} infarmable{missing.length > 1 ? 's' : ''}</span>}
          </span>
        </span>
        <SignatureIcon character={character} size="sm" />
        <span className="prefarm-row__chevron" aria-hidden="true">
          ›
        </span>
      </button>
    </li>
  )
}

/** Grouped like a released character's materials. */
function MaterialGroups({ materials, farm }: { materials: PrefarmMaterial[]; farm: FarmContext }) {
  const { groups } = useMemo(
    () => groupByCategory(materials.filter((m) => m.available).map((m) => m.entry)),
    [materials]
  )
  return (
    <>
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
    </>
  )
}

/** Materials not in the game yet: set apart so they aren't missed. */
function MissingList({ items }: { items: CostEntry[] }) {
  return (
    <div className="prefarm-missing" role="note">
      <span className="prefarm-missing__title">Infarmable pour l’instant</span>
      <span className="prefarm-missing__hint">Ces matériaux arriveront avec la mise à jour du personnage.</span>
      <ul className="calc-list">
        {items.map((item) => (
          <li key={item.id} className="calc-list__row">
            <ItemIcon id={item.id} name={item.name} rarity={item.rarity} />
            <span className="calc-list__name">
              {item.name}
              <span className="prefarm-missing__badge">Infarmable pour l’instant</span>
            </span>
            {item.count > 0 && <span className="calc-list__count">{item.count.toLocaleString('fr-FR')}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The signature weapon's picture (5★ frame), or nothing if it has none or fails to load. */
function SignatureIcon({ character, size }: { character: UpcomingCharacter; size: 'sm' | 'lg' }) {
  const [failed, setFailed] = useState(false)
  const icon = character.weapon?.icon
  if (!icon || failed) return null
  return (
    <img
      className={`prefarm-weapon prefarm-weapon--${size}`}
      src={icon}
      alt=""
      title={character.weapon?.name}
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}

/** An upcoming character's page: what to farm before release. */
function PrefarmDetail({
  character,
  farm,
  onBack
}: {
  character: UpcomingCharacter
  farm: FarmProps
  onBack: () => void
}) {
  const { own, weapon, available, missing } = usePrefarm(character)
  const links = useFarmLinks(available, farm.labelTree, farm.globalPointsByLabel, farm.collected)
  const context: FarmContext = { links, routeLabelIds: farm.routeLabelIds, onStart: farm.onStartFarmRoute }
  const route = useMemo(() => farmRouteFor(available, farm.labelTree), [available, farm.labelTree])
  const days = daysUntil(character.release)

  return (
    <div className="prefarm-detail" style={{ '--element-color': elementColor(character.element) } as CSSProperties}>
      <button className="link-btn prefarm-detail__back" data-pad-back onClick={onBack}>
        ‹ Tous les personnages à venir
      </button>

      <div className="prefarm-detail__head">
        <Portrait character={character} size="lg" />
        <div className="prefarm-detail__title">
          <span className="prefarm-detail__name">{character.name}</span>
          <span className="prefarm-row__sub">
            <span className="team__dot" />
            {describe(character)}
          </span>
          {character.release && (
            <span className="prefarm-detail__release">
              {days !== null && days >= 0
                ? `Sort le ${formatDate(character.release)}, ${releaseLabel(character.release)}`
                : `Sorti le ${formatDate(character.release)}`}
            </span>
          )}
        </div>
      </div>

      <div className="prefarm-detail__actions">
        {route.labelIds.length > 0 && (
          <button className="outline-btn" onClick={() => farm.onStartFarmRoute(route.labelIds, route.targets)}>
            Itinéraire de farm
          </button>
        )}
        {links.size > 0 && (
          <button
            className="ghost-btn"
            onClick={() => farm.onShowLabels([...new Set([...links.values()].map((l) => l.node.id))])}
          >
            Voir sur la carte
          </button>
        )}
      </div>

      <MaterialGroups materials={own} farm={context} />

      {character.weapon && weapon.some((m) => m.available) && (
        <>
          <span className="prefarm-detail__section prefarm-detail__section--weapon">
            <SignatureIcon character={character} size="lg" />
            <span>
              <span className="prefarm-detail__kicker">Arme signature</span>
              {character.weapon.name}
            </span>
          </span>
          <MaterialGroups materials={weapon} farm={context} />
        </>
      )}

      {missing.length > 0 && <MissingList items={missing} />}
    </div>
  )
}

/** One material of the total: what you have already, and what's left. */
function OwnedRow({
  item,
  owned,
  onOwned,
  farm
}: {
  item: CostEntry
  owned: number
  onOwned: (n: number) => void
  farm: FarmContext
}) {
  const [editing, setEditing] = useState(false)
  const left = Math.max(0, item.count - owned)
  const link = farm.links.get(item.name)
  return (
    <li className={`calc-list__row owned-row${left === 0 ? ' is-done' : ''}`}>
      <ItemIcon id={item.id} name={item.name} rarity={item.rarity} />
      <button className="owned-row__main" onClick={() => setEditing(true)} title="Indiquer combien vous en avez">
        <span className="calc-list__name">{item.name}</span>
        {(owned > 0 || left === 0) && (
          <span className="owned-row__sub">
            {left === 0 ? 'Complet' : `J’en ai ${owned.toLocaleString('fr-FR')}`}
          </span>
        )}
      </button>
      {editing ? (
        <input
          className="owned-row__input"
          type="number"
          min={0}
          autoFocus
          defaultValue={owned || ''}
          aria-label={`Quantité possédée de ${item.name}`}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            onOwned(Math.max(0, Math.floor(Number(e.currentTarget.value) || 0)))
            setEditing(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <span className="owned-row__count" title={`${owned} sur ${item.count}`}>
          {left === 0 ? '✓' : left.toLocaleString('fr-FR')}
          <span className="owned-row__of">/ {item.count.toLocaleString('fr-FR')}</span>
        </span>
      )}
      {link && left > 0 ? (
        <button
          className="ghost-btn ghost-btn--sm calc-list__route"
          onClick={() => farm.onStart([link.node.id], link.capped ? { [link.node.id]: left } : {})}
          title={`Itinéraire : ${link.node.name}`}
          aria-label={`Itinéraire pour ${item.name}`}
        >
          ›
        </button>
      ) : (
        <span className="calc-list__route-gap" />
      )}
    </li>
  )
}

/** The ticked characters' materials summed, minus what you already have. */
function PrefarmTotal({
  characters,
  farm,
  onBack
}: {
  characters: UpcomingCharacter[]
  farm: FarmProps
  onBack: () => void
}) {
  const dataVersion = useCharacterDataVersion()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const total = useMemo(() => prefarmTotal(characters), [characters, dataVersion])
  // Owned amounts, per material id (or name for those not in the game yet).
  const [owned, setOwned] = usePersistentState<Record<string, number>>('prefarmOwned', {})
  const ownedOf = (item: CostEntry): number => owned[String(item.id)] ?? 0
  const setOwnedOf = (item: CostEntry, n: number): void =>
    setOwned((prev) => ({ ...prev, [String(item.id)]: n }))

  // What is still needed: the route stops at these amounts.
  const remaining = useMemo(
    () =>
      total.available
        .map((item) => ({ ...item, count: Math.max(0, item.count - (owned[String(item.id)] ?? 0)) }))
        .filter((item) => item.count > 0),
    [total, owned]
  )
  const links = useFarmLinks(total.available, farm.labelTree, farm.globalPointsByLabel, farm.collected)
  const context: FarmContext = { links, routeLabelIds: farm.routeLabelIds, onStart: farm.onStartFarmRoute }
  const route = useMemo(() => farmRouteFor(remaining, farm.labelTree), [remaining, farm.labelTree])
  const { groups } = useMemo(() => groupByCategory(total.available), [total])
  const done = total.available.length - remaining.length

  return (
    <div className="prefarm-detail prefarm-total">
      <button className="link-btn prefarm-detail__back" data-pad-back onClick={onBack}>
        ‹ Tous les personnages à venir
      </button>
      <div className="prefarm-total__head">
        <span className="prefarm-detail__name">Total de {characters.length} personnage{characters.length > 1 ? 's' : ''}</span>
        <span className="prefarm-total__faces">
          {characters.map((c) => (
            <Portrait key={c.name} character={c} size="sm" />
          ))}
        </span>
        <span className="prefarm-row__meta">
          {done} matériau{done > 1 ? 'x' : ''} complet{done > 1 ? 's' : ''} sur {total.available.length}
        </span>
        <span className="region-farm__note">
          Cliquez sur un matériau pour indiquer combien vous en avez : le reste à farmer se calcule tout seul.
        </span>
      </div>

      <div className="prefarm-detail__actions">
        {route.labelIds.length > 0 && (
          <button className="outline-btn" onClick={() => farm.onStartFarmRoute(route.labelIds, route.targets)}>
            Itinéraire de farm
          </button>
        )}
        {links.size > 0 && (
          <button
            className="ghost-btn"
            onClick={() => farm.onShowLabels([...new Set([...links.values()].map((l) => l.node.id))])}
          >
            Voir sur la carte
          </button>
        )}
      </div>

      {groups.map(([cat, entries]) => (
        <div className="calc-group" key={cat}>
          <span className="calc-group__label">{CATEGORY_LABEL[cat]}</span>
          <ul className="calc-list">
            {entries.map((item) => (
              <OwnedRow
                key={item.id}
                item={item}
                owned={ownedOf(item)}
                onOwned={(n) => setOwnedOf(item, n)}
                farm={context}
              />
            ))}
          </ul>
        </div>
      ))}

      {total.missing.length > 0 && <MissingList items={total.missing} />}
    </div>
  )
}

/**
 * "Préfarm" tab: characters still to come (data/upcoming.ts, filled in by
 * hand). A list of characters; one opens its page with the materials that
 * can already be farmed, laid out like a released character's.
 */
/** openName value for the combined view. */
const TOTAL = '\u0000total'

export function PrefarmPanel(farm: FarmProps) {
  const [openName, setOpenName] = useState<string | null>(null)
  // Characters ticked for the combined total.
  const [checkedNames, setCheckedNames] = usePersistentState<string[]>('prefarmChecked', [])
  const toggleChecked = (name: string): void =>
    setCheckedNames((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]))
  // Re-read when fresh character data arrives: a character it now lists moves out of Préfarm.
  useCharacterDataVersion()
  const byDate = UPCOMING_CHARACTERS.filter((c) => !inCharacterData(c)).sort(
    (a, b) => (daysUntil(a.release) ?? 9999) - (daysUntil(b.release) ?? 9999)
  )
  const checked = byDate.filter((c) => checkedNames.includes(c.name))
  if (openName === TOTAL && checked.length > 0)
    return <PrefarmTotal characters={checked} farm={farm} onBack={() => setOpenName(null)} />
  const open = byDate.find((c) => c.name === openName)
  if (open) return <PrefarmDetail character={open} farm={farm} onBack={() => setOpenName(null)} />

  // Out already but not yet in the character data: kept, but last.
  const isOut = (c: UpcomingCharacter): boolean => (daysUntil(c.release) ?? 0) < 0
  const upcoming = byDate.filter((c) => !isOut(c))
  const released = byDate.filter(isOut)
  // One block per game version, in release order.
  const versions: { version: string; release?: string; characters: UpcomingCharacter[] }[] = []
  for (const c of upcoming) {
    const version = c.version ?? '?'
    const block = versions.find((v) => v.version === version)
    if (block) block.characters.push(c)
    else versions.push({ version, release: c.release, characters: [c] })
  }
  const row = (c: UpcomingCharacter): JSX.Element => (
    <PrefarmRow
      key={c.name}
      character={c}
      onOpen={() => setOpenName(c.name)}
      checked={checkedNames.includes(c.name)}
      onToggle={() => toggleChecked(c.name)}
    />
  )
  if (byDate.length === 0) {
    return <p className="empty-note">Aucun personnage à venir pour l’instant.</p>
  }
  return (
    <>
      {checked.length > 0 && (
        <div className="prefarm-totalbar">
          <span>
            {checked.length} coché{checked.length > 1 ? 's' : ''}
          </span>
          <button className="outline-btn" onClick={() => setOpenName(TOTAL)}>
            Voir le total à farmer
          </button>
        </div>
      )}
      {versions.map(({ version, release, characters }) => (
        <section key={version} className="prefarm-version">
          <span className="prefarm-detail__section">
            {version === '?' ? 'Version inconnue' : `Version ${version}`}
            {release && <span className="prefarm-version__date">{formatDate(release)}</span>}
          </span>
          <ul className="prefarm-list">{characters.map(row)}</ul>
        </section>
      ))}
      {released.length > 0 && (
        <>
          <span className="prefarm-detail__section">Déjà sortis</span>
          <ul className="prefarm-list prefarm-list--out">
            {released.map(row)}
          </ul>
        </>
      )}
    </>
  )
}
