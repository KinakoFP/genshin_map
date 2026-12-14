import type { MapPoint } from '../../../shared/mapTypes'

/**
 * Exploration helpers for the « Explo » tab: puzzles whose pieces are spread
 * over several map points (keys around a lock), and curated sets of one-time
 * rewards. HoYoLAB label ids are the same in every language.
 *
 * HoYoLAB never says which key opens which lock, so pieces are tied to the
 * nearest lock within a radius measured on the real map: Sumeru's sacred
 * seals sit 30-360 units from their primal obelisk, 4 to 8 per obelisk;
 * stone pillar seals 30-400 units from their phantasmal gate, 1 to 3 each.
 */
export interface ChainKind {
  key: string
  title: string
  /** What one piece and the lock are called, singular. */
  keyName: string
  lockName: string
  keyPlural: string
  lockPlural: string
  keyLabels: number[]
  lockLabels: number[]
  /** Farthest a piece can be from its lock (game units). */
  radius: number
  hint: string
  /** The pairing is a best guess (pieces travel to their lock). */
  estimated?: boolean
}

export const CHAIN_KINDS: ChainKind[] = [
  {
    key: 'obelisk',
    title: 'Sceaux sacrés → Obélisques primaux',
    keyName: 'sceau sacré',
    lockName: 'obélisque',
    keyPlural: 'sceaux sacrés',
    lockPlural: 'obélisques',
    keyLabels: [429],
    lockLabels: [444],
    radius: 450,
    hint: "Récupère les sceaux sacrés autour d'un obélisque primal, puis active-le pour ouvrir son coffre."
  },
  {
    key: 'gate',
    title: 'Sceaux de pilier → Portes fantasmatiques',
    keyName: 'sceau de pilier',
    lockName: 'porte',
    keyPlural: 'sceaux de pilier',
    lockPlural: 'portes',
    keyLabels: [397],
    lockLabels: [398],
    radius: 500,
    hint: 'Brise les sceaux des piliers en pierre près de chaque porte fantasmatique pour pouvoir la franchir.'
  },
  {
    key: 'seelie',
    title: 'Fées → Supports des Fées',
    keyName: 'fée',
    lockName: 'support',
    keyPlural: 'fées',
    lockPlural: 'supports',
    keyLabels: [18],
    lockLabels: [147],
    radius: 1600,
    hint: "Guide chaque fée jusqu'à son support : quand tous ceux d'un lieu sont allumés, un coffre apparaît.",
    estimated: true
  }
]

/** Seelies of every element, and the courts the Mondstadt ones go back to. */
export const FAIRY_LABELS = [18, 205, 148]
export const FAIRY_COURT_LABEL = 147

/** One-time rewards that are quick to grab: buried chests, unique enemies, local legends… */
export const EASY_PRIMO_LABELS = [69, 79, 547, 600, 353]

/** Oculi of every element, then the other offerings that level up a statue or a tree. */
export const OCULUS_LABELS = [5, 6, 194, 403, 508, 626, 694, 833]
export const OFFERING_LABELS = [141, 356, 470, 834]

export interface Chain {
  kind: ChainKind
  lock: MapPoint
  keys: MapPoint[]
}

const dist2 = (a: MapPoint, b: MapPoint): number => (a.x_pos - b.x_pos) ** 2 + (a.y_pos - b.y_pos) ** 2

/** Ties every piece to its nearest lock within the kind's radius. Locks with no piece are kept. */
export function buildChains(points: MapPoint[], kind: ChainKind): Chain[] {
  const keyLabels = new Set(kind.keyLabels)
  const lockLabels = new Set(kind.lockLabels)
  const locks = points.filter((p) => lockLabels.has(p.label_id))
  if (locks.length === 0) return []
  const chains = locks.map((lock) => ({ kind, lock, keys: [] as MapPoint[] }))
  const r2 = kind.radius * kind.radius
  for (const p of points) {
    if (!keyLabels.has(p.label_id)) continue
    let best = -1
    let bestD = r2
    chains.forEach((c, i) => {
      const d = dist2(p, c.lock)
      if (d <= bestD) {
        bestD = d
        best = i
      }
    })
    if (best >= 0) chains[best].keys.push(p)
  }
  return chains
}

/** Pieces still to take and whether the lock is done (everything picked). */
export function chainProgress(chain: Chain, collected: Set<number>): { keysLeft: number; done: boolean } {
  const keysLeft = chain.keys.filter((k) => !collected.has(k.id)).length
  return { keysLeft, done: keysLeft === 0 && collected.has(chain.lock.id) }
}

/** Route stop of a chain: its pieces still to take, then the lock. */
export function chainStop(chain: Chain, collected: Set<number>): number[] {
  return [...chain.keys.filter((k) => !collected.has(k.id)).map((k) => k.id), chain.lock.id]
}
