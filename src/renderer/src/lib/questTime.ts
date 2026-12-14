import type { QuestStep } from '../../../shared/questTypes'

/**
 * Quest length estimate, from what the steps ask (Project Amber data):
 * reading the dialogues plus a fixed time per objective, by kind.
 *
 * Calibrated on known lengths: Prologue Act 1 ≈ 1 h, "Pépinière dans un
 * rêve" (Aranyaka 2) ≈ 3 h, "Dainsleif" ≈ 30 min. Dialogue counts every
 * branch, so the reading rate is higher than a real one.
 */
const CHARS_PER_SECOND = 35
const STEP_BASE_SECONDS = 20

const KINDS: { seconds: number; verbs: string[] }[] = [
  { seconds: 120, verbs: ['éliminez', 'vainquez', 'nettoyez', 'défiez', 'battez', 'repoussez', 'protégez', 'affrontez'] },
  { seconds: 90, verbs: ['entrez', 'pénétrez', 'explorez', 'terminez', 'franchissez'] },
  {
    seconds: 75,
    verbs: ['résolvez', 'utilisez', 'placez', 'désactivez', 'activez', 'examinez', 'jouez', 'cuisinez', 'réparez', 'allumez']
  },
  {
    seconds: 60,
    verbs: ['rendez-vous', 'allez', 'retournez', 'rejoignez', 'suivez', 'marchez', 'avancez', 'continuez', 'poursuivez', 'quittez']
  },
  {
    seconds: 60,
    verbs: ['trouvez', 'retrouvez', 'récupérez', 'cherchez', 'recherchez', 'enquêtez', 'observez', 'collectez', 'obtenez']
  },
  { seconds: 15, verbs: ['parlez', 'interrogez', 'renseignez-vous', 'donnez', 'aidez'] },
  { seconds: 20, verbs: [''] }
]
const OTHER_SECONDS = 40
const secondsFor = new Map<string, number>()
for (const k of KINDS) for (const v of k.verbs) secondsFor.set(v, k.seconds)

/** Estimated seconds for one step (sub-quest), before the personal pace. */
export function stepSeconds(step: QuestStep): number {
  let s = STEP_BASE_SECONDS + (step.chars ?? 0) / CHARS_PER_SECOND
  for (const [verb, n] of Object.entries(step.acts ?? {})) s += (secondsFor.get(verb) ?? OTHER_SECONDS) * n
  return s
}

/** Whether these steps carry what the estimate needs (older caches don't). */
export const hasTimeData = (steps: QuestStep[] | undefined): boolean =>
  !!steps && steps.length > 0 && steps.some((s) => s.acts !== undefined)

/** How the player's real times compare to the estimate (1 = as estimated). */
export interface QuestPace {
  factor: number
  samples: number
}
export const DEFAULT_PACE: QuestPace = { factor: 1, samples: 0 }

/** One more measured quest: a moving average, so one odd run doesn't skew it. */
export function learnPace(pace: QuestPace, actualSeconds: number, estimatedSeconds: number): QuestPace {
  if (estimatedSeconds <= 0) return pace
  const ratio = Math.min(4, Math.max(0.25, actualSeconds / estimatedSeconds))
  const factor = pace.samples === 0 ? ratio : pace.factor * 0.7 + ratio * 0.3
  return { factor, samples: pace.samples + 1 }
}

/** ± spread of the shown range: wide at first, narrower as real times come in. */
export const paceSpread = (pace: QuestPace): number => (pace.samples < 3 ? 0.35 : pace.samples < 8 ? 0.25 : 0.15)

export function formatDuration(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h >= 10) return `${h} h`
  return m >= 5 ? `${h} h ${String(Math.round(m / 5) * 5).padStart(2, '0')}` : `${h} h`
}
