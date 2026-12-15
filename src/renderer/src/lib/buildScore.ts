import type { BuildNames, ShowcaseAvatar } from '../../../shared/buildTypes'
import {
  artifactsToReplace,
  mainStatsOf,
  setCounts,
  setLineMet,
  setPick,
  SLOT_LABEL,
  SLOT_OF,
  STAT_LABEL,
  statOf,
  talentLevels,
  weaponPick,
  type NameIndex
} from './builds'
import { TALENT_LABEL, type TalentBuild } from './talentPriority'

/** One part of the score: points earned out of max, and how to earn the rest. */
export interface ScorePart {
  key: 'substats' | 'mains' | 'set' | 'weapon' | 'level' | 'talents' | 'upgrades'
  label: string
  points: number
  max: number
  /** What to do to earn the missing points; null when nothing is missing. */
  todo: string | null
  /** Points that one change (the todo) brings, when less than all the missing ones. */
  gain?: number
}

export interface BuildScore {
  total: number
  parts: ScorePart[]
  /** The changes that bring the most points, biggest first. */
  gains: { text: string; points: number }[]
  grade: { label: string; tone: 'good' | 'ok' | 'bad' }
}

/** Weighted useful rolls over five pieces that count as a finished build (about 6-7 good rolls a piece). */
const ROLLS_FOR_FULL = 32
/** Useful rolls of a well-rolled replacement piece. */
const GOOD_PIECE_ROLLS = 7

const round = (n: number): number => Math.round(n * 10) / 10

/**
 * How close a showcase character is to the sheet's build, out of 100:
 * substats 30, main stats 15, set 15, weapon 15, level 10, talents 10,
 * artifact levels 5. Each part says what to change to earn its missing points.
 */
export function buildScore(
  avatar: ShowcaseAvatar,
  build: TalentBuild,
  element: string,
  idx: NameIndex | null
): BuildScore {
  const names: BuildNames | null = idx?.names ?? null
  const parts: ScorePart[] = []
  const arts = avatar.artifacts

  // Substats: useful rolls weighted by the build's order (same count as « à remplacer »).
  const scores = arts.length ? artifactsToReplace(arts, build, element) : []
  const rolls = scores.reduce((s, x) => s + x.rolls, 0)
  const subPts = Math.min(1, rolls / ROLLS_FOR_FULL) * 30
  const weakest = [...scores].sort((a, b) => a.rolls - b.rolls)[0]
  parts.push({
    key: 'substats',
    label: 'Sous-stats',
    points: subPts,
    max: 30,
    todo:
      subPts >= 29.5
        ? null
        : arts.length < 5
          ? `Équipe les ${5 - arts.length} artéfact${5 - arts.length > 1 ? 's' : ''} manquant${5 - arts.length > 1 ? 's' : ''}`
          : `Remplace ${SLOT_LABEL[weakest.slot].toLowerCase()} (${round(weakest.rolls).toLocaleString('fr-FR')} jets utiles) par une pièce mieux roulée`,
    gain:
      arts.length >= 5 && weakest
        ? Math.min(30 - subPts, (Math.max(0, GOOD_PIECE_ROLLS - weakest.rolls) / ROLLS_FOR_FULL) * 30)
        : undefined
  })

  // Main stats of sands, goblet and circlet.
  const mains = mainStatsOf(build, element).filter((m) => m.keys.length > 0)
  const wrong: string[] = []
  let okMains = 0
  for (const m of mains) {
    const a = arts.find((x) => SLOT_OF[x.slot] === m.slot)
    if (a && m.keys.includes(statOf(a.main.prop))) okMains++
    else wrong.push(`${SLOT_LABEL[m.slot].toLowerCase()} en ${m.keys.map((k) => STAT_LABEL[k]).join(' ou ')}`)
  }
  const mainPts = mains.length ? (okMains / mains.length) * 15 : 15
  parts.push({
    key: 'mains',
    label: 'Stats principales',
    points: mainPts,
    max: 15,
    todo: wrong.length ? `Prends ${wrong.join(', ')}` : null
  })

  // Set: the sheet's first line, or any other line it lists.
  const worn = setCounts(arts)
  const picks = build.artifacts.filter((l) => !l.heading).map((l) => setPick(l, idx))
  const metAt = picks.findIndex((p) => setLineMet(p, worn, names))
  const setPts = metAt === 0 ? 15 : metAt > 0 ? Math.max(9, 15 - metAt * 2) : picks.length ? 0 : 15
  const bestSet = picks[0]?.options.map((o) => (o.pieces < 4 ? `${o.name} (${o.pieces})` : o.name)).join(' + ')
  parts.push({
    key: 'set',
    label: 'Set',
    points: setPts,
    max: 15,
    todo: setPts >= 15 ? null : bestSet ? `Passe en ${bestSet}` : null
  })

  // Weapon: its place in the sheet's ranking.
  const weapons = build.weapons.filter((l) => !l.heading).map((l) => weaponPick(l, idx))
  const mine = avatar.weapon ? String(avatar.weapon.id) : null
  const at = weapons.findIndex((w) => w.id && w.id === mine)
  const rank = at >= 0 ? weapons[at].line.rank : null
  const weaponPts = rank === null ? (weapons.length ? 5 : 15) : Math.max(8, 15 - (rank - 1) * 1.5)
  const top = weapons[0]
  parts.push({
    key: 'weapon',
    label: 'Arme',
    points: weaponPts,
    max: 15,
    todo: weaponPts >= 15 || !top ? null : `Arme conseillée : ${top.name}${top.stars && top.stars <= 4 && top.refine ? ` ${top.refine}` : ''}`
  })

  // Level.
  const level = avatar.level ?? 1
  const levelPts = level >= 90 ? 10 : level >= 80 ? 8 : level >= 70 ? 5 : (level / 70) * 4
  parts.push({
    key: 'level',
    label: 'Niveau',
    points: levelPts,
    max: 10,
    todo: level >= 90 ? null : level >= 80 ? 'Monte au niveau 90' : 'Monte au niveau 80, puis 90'
  })

  // Talents the sheet ranks first, up to level 9 (10 with the crown).
  const lv = talentLevels(avatar)
  const order = [...build.order].sort((a, b) => a.rank - b.rank)
  const firsts = order.filter((t) => t.rank === order[0]?.rank)
  const keys = (firsts.length ? firsts : order).map((t) => t.talent).filter((k) => lv[k] !== undefined)
  const avg = keys.length ? keys.reduce((s, k) => s + Math.min(9, lv[k] ?? 1), 0) / keys.length : 9
  const talentPts = Math.min(1, (avg - 1) / 8) * 10
  const low = keys.filter((k) => (lv[k] ?? 1) < 9)
  parts.push({
    key: 'talents',
    label: 'Aptitudes',
    points: talentPts,
    max: 10,
    todo: low.length ? `Monte ${low.map((k) => `${TALENT_LABEL[k].toLowerCase()} (${lv[k]})`).join(', ')} vers 9-10` : null
  })

  // Artifact levels.
  const lvls = arts.map((a) => a.level ?? 0)
  const upPts = arts.length ? (lvls.reduce((s, l) => s + Math.min(20, l), 0) / (5 * 20)) * 5 : 0
  const under = arts.filter((a) => (a.level ?? 0) < 20).length
  parts.push({
    key: 'upgrades',
    label: 'Artéfacts +20',
    points: upPts,
    max: 5,
    todo: under ? `Monte ${under} artéfact${under > 1 ? 's' : ''} à +20` : null
  })

  const total = Math.round(parts.reduce((s, p) => s + p.points, 0))
  const gains = parts
    .filter((p) => p.todo && p.max - p.points >= 0.5)
    .map((p) => ({ text: p.todo!, points: Math.round(p.gain ?? p.max - p.points) }))
    .filter((g) => g.points > 0)
    .sort((a, b) => b.points - a.points)
  const grade =
    total >= 85
      ? { label: 'build abouti', tone: 'good' as const }
      : total >= 70
        ? { label: 'bon build', tone: 'good' as const }
        : total >= 50
          ? { label: 'en bonne voie', tone: 'ok' as const }
          : { label: 'à construire', tone: 'bad' as const }
  return { total, parts, gains, grade }
}
