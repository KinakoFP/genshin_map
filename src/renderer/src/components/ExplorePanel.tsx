import { useMemo, useState } from 'react'
import type { AreaLabel, MapLabelNode, MapPoint } from '../../../shared/mapTypes'
import { usePersistentState } from '../hooks/usePersistentState'
import { Fill } from './Fill'
import {
  CHAIN_KINDS,
  EASY_PRIMO_LABELS,
  FAIRY_COURT_LABEL,
  FAIRY_LABELS,
  OCULUS_LABELS,
  OFFERING_LABELS,
  chainProgress,
  chainStop,
  type Chain
} from '../lib/explore'

const fmt = (n: number): string => n.toLocaleString('fr-FR')

interface LabelRow {
  id: number
  node: MapLabelNode
  total: number
  left: number
}

/**
 * « Explo » tab: puzzles in several pieces (keys → lock), seelies, quick
 * one-time rewards and oculi, each with its own route, region by region.
 */
export function ExplorePanel({
  points,
  chains,
  labelsById,
  areas,
  collected,
  onTeyvat,
  onReturnToTeyvat,
  onStartRoute,
  onShowLabels,
  onLocatePoints
}: {
  /** Points of the map on screen. */
  points: MapPoint[]
  /** Every chain of every kind on this map (App.tsx, also drawn on the map). */
  chains: Chain[]
  labelsById: Map<number, MapLabelNode>
  areas: AreaLabel[]
  collected: Set<number>
  onTeyvat: boolean
  onReturnToTeyvat: () => void
  /** Tour through these labels, limited to these points, optionally as ready-made stops. */
  onStartRoute: (labelIds: number[], pointIds: Set<number>, groups?: number[][]) => void
  onShowLabels: (labelIds: number[]) => void
  onLocatePoints: (ids: number[]) => void
}) {
  const [areaId, setAreaId] = usePersistentState<number>('exploreArea', 0)
  const [openKind, setOpenKind] = useState<string | null>(null)

  const inArea = (p: MapPoint): boolean => !areaId || p.area_id === areaId
  const regionIds = useMemo(() => {
    const wanted = new Set([
      ...CHAIN_KINDS.flatMap((k) => [...k.keyLabels, ...k.lockLabels]),
      ...FAIRY_LABELS,
      ...EASY_PRIMO_LABELS,
      ...OCULUS_LABELS,
      ...OFFERING_LABELS
    ])
    return new Set(points.filter((p) => wanted.has(p.label_id)).map((p) => p.area_id))
  }, [points])
  const regions = areas.filter((a) => regionIds.has(a.id))

  const rowsOf = (labelIds: number[]): LabelRow[] => {
    const rows: LabelRow[] = []
    for (const id of labelIds) {
      const node = labelsById.get(id)
      if (!node) continue
      const pts = points.filter((p) => p.label_id === id && inArea(p))
      if (pts.length === 0) continue
      rows.push({ id, node, total: pts.length, left: pts.filter((p) => !collected.has(p.id)).length })
    }
    return rows
  }
  const leftIds = (labelIds: number[]): Set<number> => {
    const wanted = new Set(labelIds)
    return new Set(points.filter((p) => wanted.has(p.label_id) && inArea(p) && !collected.has(p.id)).map((p) => p.id))
  }

  if (!onTeyvat)
    return (
      <div className="empty-note">
        Ces énigmes et itinéraires sont sur la carte de Teyvat.{' '}
        <button className="link-btn" onClick={onReturnToTeyvat}>
          Revenir sur Teyvat
        </button>
      </div>
    )

  const fairyRows = rowsOf(FAIRY_LABELS)
  const primoRows = rowsOf(EASY_PRIMO_LABELS)
  const oculusRows = rowsOf([...OCULUS_LABELS, ...OFFERING_LABELS])

  return (
    <div className="explore">
      <label className="region-farm__pick">
        <span className="eyebrow">Région</span>
        <select
          className="region-farm__select"
          value={areaId}
          onChange={(e) => setAreaId(Number(e.target.value))}
          aria-label="Région explorée"
        >
          <option value={0}>Tout Teyvat</option>
          {regions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      <section className="explore-section">
        <header className="explore-section__head">
          <span className="eyebrow">Énigmes en plusieurs étapes</span>
        </header>
        <p className="explore-section__note">
          Les pièces sont reliées à leur serrure sur la carte. L'itinéraire les fait d'abord, puis la serrure.
        </p>
        {CHAIN_KINDS.map((kind) => {
          const list = chains.filter((c) => c.kind === kind && inArea(c.lock))
          if (list.length === 0) return null
          return (
            <ChainCard
              key={kind.key}
              chains={list}
              collected={collected}
              open={openKind === kind.key}
              onToggle={() => setOpenKind((k) => (k === kind.key ? null : kind.key))}
              onStartRoute={onStartRoute}
              onShowLabels={onShowLabels}
              onLocatePoints={onLocatePoints}
            />
          )
        })}
        {!CHAIN_KINDS.some((kind) => chains.some((c) => c.kind === kind && inArea(c.lock))) && (
          <p className="empty-note">Aucune énigme de ce genre dans cette région.</p>
        )}
      </section>

      <RouteSection
        title="Fées"
        note="Chaque fée se suit jusqu'à son support ou sa statue, puis donne un coffre."
        rows={fairyRows}
        routeLabel="Itinéraire des fées"
        onStart={() => onStartRoute(FAIRY_LABELS, leftIds(FAIRY_LABELS))}
        onShow={() => onShowLabels([...FAIRY_LABELS, FAIRY_COURT_LABEL])}
      />
      <RouteSection
        title="Primogemmes faciles"
        note="Récompenses uniques et rapides : coffres enterrés, ennemis uniques, légendes locales, défis…"
        rows={primoRows}
        routeLabel="Itinéraire des primogemmes"
        onStart={() => onStartRoute(EASY_PRIMO_LABELS, leftIds(EASY_PRIMO_LABELS))}
        onShow={() => onShowLabels(EASY_PRIMO_LABELS)}
      />
      <RouteSection
        title="Oculus et offrandes"
        note="Tout ce qui fait monter les Statues des Sept et les arbres des régions."
        rows={oculusRows}
        routeLabel="Itinéraire des oculus"
        onStart={() => {
          const ids = [...OCULUS_LABELS, ...OFFERING_LABELS]
          onStartRoute(ids, leftIds(ids))
        }}
        onShow={() => onShowLabels([...OCULUS_LABELS, ...OFFERING_LABELS])}
      />
    </div>
  )
}

function Bar({ done, total }: { done: number; total: number }) {
  return (
    <span className="cat-rule explore-bar" aria-hidden="true">
      <Fill pct={total ? (done / total) * 100 : 0} />
    </span>
  )
}

function ChainCard({
  chains,
  collected,
  open,
  onToggle,
  onStartRoute,
  onShowLabels,
  onLocatePoints
}: {
  chains: Chain[]
  collected: Set<number>
  open: boolean
  onToggle: () => void
  onStartRoute: (labelIds: number[], pointIds: Set<number>, groups?: number[][]) => void
  onShowLabels: (labelIds: number[]) => void
  onLocatePoints: (ids: number[]) => void
}) {
  const kind = chains[0].kind
  const progress = chains.map((c) => ({ chain: c, ...chainProgress(c, collected) }))
  const done = progress.filter((p) => p.done).length
  const keysLeft = progress.reduce((n, p) => n + p.keysLeft, 0)
  const todo = progress.filter((p) => !p.done)
  const labels = [...kind.keyLabels, ...kind.lockLabels]
  const start = (): void => {
    const groups = todo.map((p) => chainStop(p.chain, collected))
    onStartRoute(labels, new Set(groups.flat()), groups)
  }
  return (
    <div className={`explore-card${open ? ' is-open' : ''}`}>
      <button className="explore-card__head" onClick={onToggle} aria-expanded={open}>
        <span className="explore-card__title">{kind.title}</span>
        <span className="explore-card__count">
          {done}/{chains.length}
        </span>
      </button>
      <Bar done={done} total={chains.length} />
      <span className="explore-card__sub">
        {todo.length === 0
          ? 'Tout est fait ici.'
          : `${todo.length} ${todo.length > 1 ? kind.lockPlural : kind.lockName} à faire · ${keysLeft} ${keysLeft > 1 ? kind.keyPlural : kind.keyName} à trouver`}
      </span>
      {open && (
        <>
          <p className="explore-section__note">
            {kind.hint}
            {kind.estimated && ' Le lien entre chaque fée et son support est estimé (le plus proche).'}
          </p>
          <ul className="explore-chains">
            {progress.map(({ chain, keysLeft: left, done: isDone }, i) => (
              <li key={chain.lock.id} className={`explore-chain${isDone ? ' is-done' : ''}`}>
                <button
                  className="cat-name cat-name--locate"
                  onClick={() => onLocatePoints([chain.lock.id, ...chain.keys.map((k) => k.id)])}
                  title="Voir sur la carte"
                >
                  {kind.lockName.charAt(0).toUpperCase() + kind.lockName.slice(1)} {i + 1}
                </button>
                <span className="explore-chain__keys" title={`${kind.keyPlural} trouvés`}>
                  {chain.keys.length === 0
                    ? 'aucune pièce connue'
                    : `${chain.keys.length - left}/${chain.keys.length} ${chain.keys.length > 1 ? kind.keyPlural : kind.keyName}`}
                </span>
                <span className="explore-chain__state">{isDone ? '✓' : left === 0 ? 'à ouvrir' : ''}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="explore-card__actions">
        {todo.length > 0 && (
          <button className="outline-btn" onClick={start} title="Une étape par serrure : ses pièces d'abord, puis la serrure">
            Itinéraire · {todo.length} étape{todo.length > 1 ? 's' : ''}
          </button>
        )}
        <button className="ghost-btn" onClick={() => onShowLabels(labels)}>
          Afficher
        </button>
      </div>
    </div>
  )
}

function RouteSection({
  title,
  note,
  rows,
  routeLabel,
  onStart,
  onShow
}: {
  title: string
  note: string
  rows: LabelRow[]
  routeLabel: string
  onStart: () => void
  onShow: () => void
}) {
  if (rows.length === 0) return null
  const total = rows.reduce((n, r) => n + r.total, 0)
  const left = rows.reduce((n, r) => n + r.left, 0)
  return (
    <section className="explore-section">
      <header className="explore-section__head">
        <span className="eyebrow">{title}</span>
        <span className="region-farm__meta">
          {fmt(total - left)}/{fmt(total)}
        </span>
      </header>
      <Bar done={total - left} total={total} />
      <p className="explore-section__note">{note}</p>
      <ul className="region-labels">
        {rows.map((row) => (
          <li key={row.id} className={`cat-row cat-row--leaf${row.left === 0 ? ' is-done' : ''}`}>
            <span className="cat-icon">{row.node.icon && <img src={row.node.icon} alt="" />}</span>
            <span className="cat-name">{row.node.name}</span>
            <span className={`cat-count${row.left === 0 ? ' is-complete' : ''}`}>
              {fmt(row.left)}
              <span className="cat-count__total"> / {fmt(row.total)}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="explore-card__actions">
        {left > 0 ? (
          <button className="outline-btn" onClick={onStart}>
            {routeLabel} · {fmt(left)} points
          </button>
        ) : (
          <span className="region-farm__note">Tout est fait ici.</span>
        )}
        <button className="ghost-btn" onClick={onShow}>
          Afficher
        </button>
      </div>
    </section>
  )
}
