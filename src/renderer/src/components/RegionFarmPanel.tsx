import { useMemo } from 'react'
import type { AreaLabel, MapLabelNode, MapPoint, MapZone } from '../../../shared/mapTypes'
import { numberSetCodec, usePersistentState } from '../hooks/usePersistentState'
import { assignPointsToZones, DEFAULT_REGION_ROOTS, rootOfLeaves, zonesOfArea } from '../lib/regionZones'

interface Tally {
  total: number
  left: number
}

/**
 * Region farm: pick a nation, see everything still to pick up there (by
 * default oculi, chests and ores, no plants), zone by zone. Zones already
 * cleared are ticked off and drop out of the totals and of the route.
 */
export function RegionFarmPanel({
  labelTree,
  points,
  zones,
  areas,
  currentMapId,
  collected,
  onLocateZone,
  onLocateLabel,
  onStartRoute
}: {
  labelTree: MapLabelNode[]
  /** Points of the map on screen (zones are per map). */
  points: MapPoint[]
  zones: MapZone[]
  areas: AreaLabel[]
  currentMapId: number
  collected: Set<number>
  onLocateZone: (zone: MapZone) => void
  onLocateLabel: (labelId: number) => void
  /** Tour through these labels, limited to these points. */
  onStartRoute: (labelIds: number[], pointIds: Set<number>) => void
}) {
  const regions = useMemo(
    () => areas.filter((a) => a.map_id === currentMapId && zones.some((z) => z.area_id === a.id)),
    [areas, zones, currentMapId]
  )
  const [savedAreaId, setAreaId] = usePersistentState<number | null>('regionFarmArea', null)
  const area = regions.find((a) => a.id === savedAreaId) ?? regions[0] ?? null
  const [roots, setRoots] = usePersistentState<number[]>('regionFarmRoots', DEFAULT_REGION_ROOTS)
  const [done, setDone] = usePersistentState<Set<number>>('regionZonesDone', new Set(), numberSetCodec)

  const areaZones = useMemo(() => (area ? zonesOfArea(zones, area.id) : []), [zones, area])
  const areaPoints = useMemo(() => (area ? points.filter((p) => p.area_id === area.id) : []), [points, area])
  const zoneOf = useMemo(() => assignPointsToZones(areaPoints, areaZones), [areaPoints, areaZones])
  const rootOf = useMemo(() => rootOfLeaves(labelTree), [labelTree])
  const labelsById = useMemo(() => {
    const byId = new Map<number, MapLabelNode>()
    const visit = (n: MapLabelNode): void => {
      byId.set(n.id, n)
      n.children.forEach(visit)
    }
    labelTree.forEach(visit)
    return byId
  }, [labelTree])

  // Root categories that have something in this region, with their counts.
  const rootTallies = useMemo(() => {
    const counts = new Map<number, number>()
    for (const p of areaPoints) {
      const root = rootOf.get(p.label_id)
      if (root !== undefined) counts.set(root, (counts.get(root) ?? 0) + 1)
    }
    return labelTree.filter((r) => counts.has(r.id)).map((r) => ({ node: r, count: counts.get(r.id)! }))
  }, [areaPoints, rootOf, labelTree])

  const { byZone, byLabel, routePoints } = useMemo(() => {
    const wanted = new Set(roots)
    const byZone = new Map<number, Tally>()
    const byLabel = new Map<number, Tally>()
    const routePoints = new Set<number>()
    for (const p of areaPoints) {
      const root = rootOf.get(p.label_id)
      if (root === undefined || !wanted.has(root)) continue
      const zoneId = zoneOf.get(p.id)
      if (zoneId === undefined) continue
      const isLeft = !collected.has(p.id)
      const z = byZone.get(zoneId) ?? { total: 0, left: 0 }
      z.total++
      if (isLeft) z.left++
      byZone.set(zoneId, z)
      if (done.has(zoneId)) continue
      const l = byLabel.get(p.label_id) ?? { total: 0, left: 0 }
      l.total++
      if (isLeft) {
        l.left++
        routePoints.add(p.id)
      }
      byLabel.set(p.label_id, l)
    }
    return { byZone, byLabel, routePoints }
  }, [areaPoints, rootOf, zoneOf, roots, collected, done])

  const labelRows = useMemo(
    () =>
      [...byLabel.entries()]
        .filter(([, t]) => t.left > 0)
        .map(([id, t]) => ({ node: labelsById.get(id), id, ...t }))
        .filter((r): r is typeof r & { node: MapLabelNode } => !!r.node)
        .sort((a, b) => b.left - a.left),
    [byLabel, labelsById]
  )
  const totalLeft = labelRows.reduce((n, r) => n + r.left, 0)
  const doneCount = areaZones.filter((z) => done.has(z.id)).length

  if (regions.length === 0) {
    return (
      <p className="empty-note">
        {zones.length === 0
          ? 'Les zones de cette carte ne sont pas encore chargées. Rafraîchissez les données de la carte.'
          : 'Pas de zones publiées pour cette carte. Revenez sur Teyvat pour le farm de région.'}
      </p>
    )
  }

  const toggleDone = (zoneId: number, value: boolean): void =>
    setDone((prev) => {
      const next = new Set(prev)
      if (value) next.add(zoneId)
      else next.delete(zoneId)
      return next
    })
  const toggleRoot = (rootId: number): void =>
    setRoots((prev) => (prev.includes(rootId) ? prev.filter((id) => id !== rootId) : [...prev, rootId]))

  return (
    <div className="region-farm">
      <label className="region-farm__pick">
        <span className="eyebrow">Région</span>
        <select
          className="region-farm__select"
          value={area?.id ?? ''}
          onChange={(e) => setAreaId(Number(e.target.value))}
          aria-label="Région à farmer"
        >
          {regions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      <div className="region-farm__roots" role="group" aria-label="Ressources comptées">
        {rootTallies.map(({ node }) => {
          const on = roots.includes(node.id)
          return (
            <button
              key={node.id}
              className={`region-chip${on ? ' is-on' : ''}`}
              aria-pressed={on}
              onClick={() => toggleRoot(node.id)}
            >
              {node.name}
            </button>
          )
        })}
      </div>

      <div className="region-farm__section">
        <span className="eyebrow">Zones</span>
        <span className="region-farm__meta">
          {doneCount} faite{doneCount > 1 ? 's' : ''} sur {areaZones.length}
          {doneCount > 0 && (
            <button className="link-btn" onClick={() => toggleZones(areaZones, false, setDone)}>
              Tout décocher
            </button>
          )}
        </span>
      </div>
      <ul className="region-zones">
        {areaZones.map((zone) => {
          const t = byZone.get(zone.id) ?? { total: 0, left: 0 }
          const isDone = done.has(zone.id)
          const pct = t.total > 0 ? ((t.total - t.left) / t.total) * 100 : 0
          return (
            <li key={zone.id} className={`cat-row cat-row--leaf region-zone${isDone ? ' is-done' : ''}`}>
              <label className="check region-zone__check" title={isDone ? 'Marquer à faire' : 'Marquer comme faite'}>
                <input
                  type="checkbox"
                  checked={isDone}
                  aria-label={`${zone.name} faite`}
                  onChange={(e) => toggleDone(zone.id, e.target.checked)}
                />
                <span className="check__box" aria-hidden="true" />
              </label>
              <button className="cat-name cat-name--locate" onClick={() => onLocateZone(zone)} title="Voir la zone">
                {zone.name}
              </button>
              {t.total > 0 && (
                <span className={`cat-count${t.left === 0 ? ' is-complete' : ''}`}>
                  {t.left.toLocaleString('fr-FR')}
                  <span className="cat-count__total"> restants</span>
                </span>
              )}
              <span className="cat-rule" aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </span>
            </li>
          )
        })}
      </ul>

      <div className="region-farm__section">
        <span className="eyebrow">Reste à récupérer</span>
        <span className="region-farm__meta">{totalLeft.toLocaleString('fr-FR')}</span>
      </div>
      {labelRows.length === 0 ? (
        <p className="empty-note">
          {doneCount === areaZones.length ? 'Toutes les zones sont faites.' : 'Rien à récupérer avec ces ressources.'}
        </p>
      ) : (
        <ul className="region-labels">
          {labelRows.map((row) => (
            <li key={row.id} className="cat-row cat-row--leaf">
              <span className="cat-icon">{row.node.icon && <img src={row.node.icon} alt="" />}</span>
              <button className="cat-name cat-name--locate" onClick={() => onLocateLabel(row.id)} title="Localiser">
                {row.node.name}
              </button>
              <span className="cat-count">
                {row.left.toLocaleString('fr-FR')}
                <span className="cat-count__total"> / {row.total.toLocaleString('fr-FR')}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {routePoints.size > 0 && (
        <button
          className="outline-btn region-farm__route"
          onClick={() => onStartRoute(labelRows.map((r) => r.id), routePoints)}
        >
          Itinéraire dans les zones restantes
        </button>
      )}
      <p className="region-farm__note">
        Zones et contours d'après HoYoLAB : un point en bordure peut être compté dans la zone voisine.
      </p>
    </div>
  )
}

function toggleZones(
  zones: MapZone[],
  value: boolean,
  setDone: (fn: (prev: Set<number>) => Set<number>) => void
): void {
  setDone((prev) => {
    const next = new Set(prev)
    for (const z of zones) {
      if (value) next.add(z.id)
      else next.delete(z.id)
    }
    return next
  })
}
