import { useMemo, useState, type CSSProperties } from 'react'
import type { MapLabelNode } from '../../../shared/mapTypes'
import type { GlobalPoint } from '../hooks/useAllMapsData'
import { useCharacterDataVersion } from '../data/characterStore'
import { UPCOMING_CHARACTERS, type UpcomingCharacter } from '../data/upcoming'
import { elementColor } from '../lib/elements'
import { materialIconUrl } from '../lib/characterCost'
import { farmRouteFor } from '../lib/farmRoute'
import { daysUntil, prefarmMaterials, prefarmWeaponMaterials } from '../lib/prefarm'
import { CostTile, useFarmLinks, type FarmContext } from './AscensionCalculator'

interface FarmProps {
  labelTree: MapLabelNode[]
  collected: Set<number>
  globalPointsByLabel: Map<number, GlobalPoint[]>
  routeLabelIds: number[]
  onStartFarmRoute: (labelIds: number[], targets: Record<number, number>) => void
  /** Adds these categories to the map. */
  onShowLabels: (labelIds: number[]) => void
}

function releaseLabel(release: string | undefined): string | null {
  const days = daysUntil(release)
  if (days === null || !release) return null
  const date = new Date(`${release}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
  if (days > 1) return `Sortie dans ${days} jours · ${date}`
  if (days === 1) return `Sortie demain · ${date}`
  if (days === 0) return 'Sortie aujourd’hui'
  return `Sorti le ${date}`
}

function Portrait({ character }: { character: UpcomingCharacter }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="avatar-tile prefarm-card__avatar">
      {!failed ? (
        <img src={character.icon} alt="" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <span className="weapon-tile__initial">{character.name.charAt(0)}</span>
      )}
    </span>
  )
}

/** A material that doesn't exist in the game yet: shown, but nothing to farm. */
function NewMaterialTile({ id, name }: { id: number; name: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="calc-tile prefarm-tile--new" title={`${name} · pas encore obtenable`}>
      {!failed ? (
        <img className="calc-icon" src={materialIconUrl(id)} alt="" onError={() => setFailed(true)} />
      ) : (
        <span className="calc-icon calc-icon--fallback">?</span>
      )}
      <span className="calc-tile__count">Nouv.</span>
    </span>
  )
}

function PrefarmCard({ character, farm }: { character: UpcomingCharacter; farm: FarmProps }) {
  const dataVersion = useCharacterDataVersion()
  const materials = useMemo(() => prefarmMaterials(character), [character, dataVersion])
  const weaponMaterials = useMemo(() => prefarmWeaponMaterials(character), [character, dataVersion])
  // Map links and the route cover the weapon's materials too.
  const available = useMemo(
    () => [...materials, ...weaponMaterials].filter((m) => m.available).map((m) => m.entry),
    [materials, weaponMaterials]
  )
  const links = useFarmLinks(available, farm.labelTree, farm.globalPointsByLabel, farm.collected)
  const context: FarmContext = { links, routeLabelIds: farm.routeLabelIds, onStart: farm.onStartFarmRoute }
  const route = useMemo(() => farmRouteFor(available, farm.labelTree), [available, farm.labelTree])
  const newCount = materials.length + weaponMaterials.length - available.length
  const release = releaseLabel(character.release)

  return (
    <li className="prefarm-card" style={{ '--element-color': elementColor(character.element) } as CSSProperties}>
      <div className="prefarm-card__head">
        <Portrait character={character} />
        <div className="prefarm-card__title">
          <span className="prefarm-card__name">{character.name}</span>
          <span className="prefarm-card__sub">
            <span className="team__dot" />
            {character.element} · {character.rarity}★{character.weaponType ? ` · ${character.weaponType}` : ''}
          </span>
          {release && <span className="prefarm-card__release">{release}</span>}
        </div>
      </div>

      {materials.length === 0 ? (
        <p className="weapon-card__note">Aucun matériau renseigné.</p>
      ) : (
        <div className="calc-tiles prefarm-card__tiles">
          {materials.map(({ entry, available: ok }) =>
            ok ? (
              <CostTile key={entry.id} item={entry} farm={context} />
            ) : (
              <NewMaterialTile key={entry.id} id={entry.id} name={entry.name} />
            )
          )}
        </div>
      )}

      {character.weapon && weaponMaterials.length > 0 && (
        <>
          <span className="prefarm-card__weapon">Arme · {character.weapon.name}</span>
          <div className="calc-tiles prefarm-card__tiles">
            {weaponMaterials.map(({ entry, available: ok }) =>
              ok ? (
                <CostTile key={entry.id} item={entry} farm={context} />
              ) : (
                <NewMaterialTile key={entry.id} id={entry.id} name={entry.name} />
              )
            )}
          </div>
        </>
      )}

      <div className="prefarm-card__foot">
        <span>
          {available.length} préfarmable{available.length > 1 ? 's' : ''}
          {newCount > 0 && ` · ${newCount} pas encore en jeu`}
        </span>
        <span className="prefarm-card__actions">
          {links.size > 0 && (
            <button
              className="link-btn"
              onClick={() => farm.onShowLabels([...new Set([...links.values()].map((l) => l.node.id))])}
              title="Afficher sur la carte les lieux de farm déjà disponibles"
            >
              Afficher sur la carte
            </button>
          )}
          {route.labelIds.length > 0 && (
            <button className="link-btn" onClick={() => farm.onStartFarmRoute(route.labelIds, route.targets)}>
              Itinéraire
            </button>
          )}
        </span>
      </div>
    </li>
  )
}

/**
 * "Préfarm" tab: characters still to come (data/upcoming.ts, filled in by
 * hand) and which of their materials can already be farmed.
 */
export function PrefarmPanel(farm: FarmProps) {
  const byDate = UPCOMING_CHARACTERS.slice().sort(
    (a, b) => (daysUntil(a.release) ?? 9999) - (daysUntil(b.release) ?? 9999)
  )
  // Out already: kept (still handy until removed from the file), but last.
  const isOut = (c: UpcomingCharacter): boolean => (daysUntil(c.release) ?? 0) < 0
  const upcoming = byDate.filter((c) => !isOut(c))
  const released = byDate.filter(isOut)
  if (byDate.length === 0) {
    return (
      <div className="prefarm-empty">
        <p className="empty-note">Aucun personnage à venir pour l’instant.</p>
        <p className="region-farm__note">
          Ajoutez-les dans src/renderer/src/data/upcoming.ts : nom, portrait et identifiants des matériaux. Ceux qui
          existent déjà en jeu deviennent farmables ici, avec leur itinéraire.
        </p>
      </div>
    )
  }
  return (
    <>
      <ul className="prefarm-list">
        {upcoming.map((c) => (
          <PrefarmCard key={c.name} character={c} farm={farm} />
        ))}
      </ul>
      {released.length > 0 && (
        <>
          <div className="region-farm__section">
            <span className="eyebrow">Déjà sortis</span>
          </div>
          <ul className="prefarm-list prefarm-list--out">
            {released.map((c) => (
              <PrefarmCard key={c.name} character={c} farm={farm} />
            ))}
          </ul>
        </>
      )}
    </>
  )
}
