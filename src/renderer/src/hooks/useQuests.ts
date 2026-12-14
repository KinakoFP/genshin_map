import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AreaLabel, MapPoint } from '../../../shared/mapTypes'
import type { QuestDetails, QuestListPayload, QuestSyncProgress } from '../../../shared/questTypes'
import { PRIMOGEM_ID, buildQuests, matchQuestPoints, type Quest } from '../lib/quests'
import { DEFAULT_PACE, hasTimeData, learnPace, paceSpread, stepSeconds, type QuestPace } from '../lib/questTime'
import { usePersistentState } from './usePersistentState'
import { LANG } from './useMapData'
import type { GlobalPoint } from './useAllMapsData'

/** A quest's numbers for sorting and display (what is left of it). */
export interface QuestStats {
  /** Estimated seconds left, at the player's pace; null without step data. */
  seconds: number | null
  /** Estimated seconds for the whole quest, at the player's pace. */
  fullSeconds: number | null
  primos: number
}

export interface QuestsState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  quests: Quest[]
  details: QuestDetails
  items: QuestListPayload['items']
  /** Background sync (steps/rewards, then map notes), null when idle. */
  sync: QuestSyncProgress | null
  /** Steps and rewards still being fetched (first sync). */
  syncing: boolean
  /** Where each quest point is: its map and the point itself. */
  pointsById: Map<number, GlobalPoint>
  isDone: (q: Quest) => boolean
  stats: (q: Quest) => QuestStats
  /** The player's measured pace vs the estimate, and the ± range it gives. */
  pace: QuestPace
  spread: number
  /** Running stopwatches: quest id → start time (ms). */
  timers: Record<string, { start: number; estimate: number }>
  startTimer: (q: Quest) => void
  stopTimer: (q: Quest) => void
  isStepDone: (stepId: number) => boolean
  toggleQuest: (q: Quest) => void
  toggleStep: (q: Quest, stepId: number) => void
  reload: () => void
}

/**
 * Quest guide: list, steps and rewards from Project Amber (fetched at
 * runtime, see quests.rs), placed on the map through the notes of
 * HoYoLAB's "Quête du monde" points. Loads only once `active` (the tab is
 * opened): the first sync fetches every quest once, later ones only new ones.
 */
export function useQuests({
  active,
  questPoints,
  areas
}: {
  active: boolean
  questPoints: GlobalPoint[] | undefined
  areas: AreaLabel[]
}): QuestsState {
  const [status, setStatus] = useState<QuestsState['status']>('idle')
  const [error, setError] = useState<string | null>(null)
  const [list, setList] = useState<QuestListPayload | null>(null)
  const [details, setDetails] = useState<QuestDetails>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [sync, setSync] = useState<QuestSyncProgress | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [doneIds, setDoneIds] = usePersistentState<number[]>('questsDone', [])
  const [stepIds, setStepIds] = usePersistentState<number[]>('questStepsDone', [])
  const [pace, setPace] = usePersistentState<QuestPace>('questPace', DEFAULT_PACE)
  const [timers, setTimers] = usePersistentState<Record<string, { start: number; estimate: number }>>(
    'questTimers',
    {}
  )
  const started = useRef(false)

  const load = useCallback((force: boolean) => {
    setStatus('loading')
    setError(null)
    Promise.all([window.api.getQuestList(force), window.api.getQuestDetails()])
      .then(([payload, cached]) => {
        setList(payload)
        setDetails(cached)
        setStatus('ready')
        setSyncing(true)
        // Then, quietly: the steps and rewards not cached yet.
        return window.api.syncQuestDetails(payload.quests.filter((q) => q.type).map((q) => q.id))
      })
      .then((all) => setDetails(all))
      .catch((e: Error) => {
        setError(e.message)
        setStatus((s) => (s === 'ready' ? s : 'error'))
      })
      .finally(() => {
        setSync(null)
        setSyncing(false)
      })
  }, [])

  useEffect(() => window.api.onQuestSync((p) => setSync(p.done >= p.total ? null : p)), [])

  useEffect(() => {
    if (!active || started.current) return
    started.current = true
    load(false)
  }, [active, load])

  // Map notes, once the quest points of every map are known.
  const pointKey = questPoints?.length ?? 0
  useEffect(() => {
    if (!active || !questPoints || questPoints.length === 0) return
    let cancelled = false
    const byMap = new Map<number, number[]>()
    for (const { mapId, point } of questPoints) byMap.set(mapId, [...(byMap.get(mapId) ?? []), point.id])
    Promise.all(
      [...byMap].map(([mapId, ids]) => window.api.getQuestPointNotes(ids, LANG, mapId).catch(() => ({})))
    ).then((parts) => {
      if (!cancelled) setNotes(Object.assign({}, ...parts))
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, pointKey])

  const pointsById = useMemo(() => new Map((questPoints ?? []).map((g) => [g.point.id, g])), [questPoints])

  const quests = useMemo(() => {
    if (!list) return []
    const byQuest = matchQuestPoints(list.quests, details, notes)
    const points = new Map<number, MapPoint>([...pointsById].map(([id, g]) => [id, g.point]))
    return buildQuests(list.quests, byQuest, points, areas)
  }, [list, details, notes, pointsById, areas])

  const done = useMemo(() => new Set(doneIds), [doneIds])
  const steps = useMemo(() => new Set(stepIds), [stepIds])
  const isStepDone = useCallback((id: number) => steps.has(id), [steps])
  const isDone = useCallback(
    (q: Quest) => {
      if (done.has(q.id)) return true
      const s = details[q.id]?.steps
      return !!s && s.length > 0 && s.every((x) => steps.has(x.id))
    },
    [done, steps, details]
  )

  // Raw estimate (before the pace) of the steps not done yet.
  const rawLeft = useCallback(
    (q: Quest): number | null => {
      const list = details[q.id]?.steps
      if (!hasTimeData(list)) return null
      return list!.reduce((t, s) => (steps.has(s.id) ? t : t + stepSeconds(s)), 0)
    },
    [details, steps]
  )

  const stats = useCallback(
    (q: Quest): QuestStats => {
      const list = details[q.id]?.steps ?? []
      const done = isDone(q)
      const left = done ? 0 : rawLeft(q)
      const full = hasTimeData(list) ? list.reduce((t, s) => t + stepSeconds(s), 0) : null
      let primos = 0
      if (!done)
        for (const s of list) if (!steps.has(s.id)) primos += s.rewards.find(([id]) => id === PRIMOGEM_ID)?.[1] ?? 0
      return {
        seconds: left === null ? null : left * pace.factor,
        fullSeconds: full === null ? null : full * pace.factor,
        primos
      }
    },
    [details, isDone, rawLeft, steps, pace.factor]
  )

  const startTimer = useCallback(
    (q: Quest) => setTimers((prev) => ({ ...prev, [q.id]: { start: Date.now(), estimate: rawLeft(q) ?? 0 } })),
    [rawLeft, setTimers]
  )
  const stopTimer = useCallback(
    (q: Quest) =>
      setTimers((prev) => {
        const next = { ...prev }
        delete next[q.id]
        return next
      }),
    [setTimers]
  )
  // A quest finished with its stopwatch running: its real time teaches the
  // pace (ignored when absurd: under 2 min or over 8 h).
  const finishTimer = useCallback(
    (q: Quest) => {
      const t = timers[q.id]
      if (!t) return
      const seconds = (Date.now() - t.start) / 1000
      if (seconds > 120 && seconds < 8 * 3600 && t.estimate > 0) setPace((p) => learnPace(p, seconds, t.estimate))
      stopTimer(q)
    },
    [timers, setPace, stopTimer]
  )

  const toggleQuest = useCallback(
    (q: Quest) => {
      const stepList = (details[q.id]?.steps ?? []).map((s) => s.id)
      if (!isDone(q)) finishTimer(q)
      if (isDone(q)) {
        setDoneIds((prev) => prev.filter((id) => id !== q.id))
        setStepIds((prev) => prev.filter((id) => !stepList.includes(id)))
      } else {
        setDoneIds((prev) => [...prev, q.id])
        setStepIds((prev) => [...new Set([...prev, ...stepList])])
      }
    },
    [details, isDone, setDoneIds, setStepIds, finishTimer]
  )

  const toggleStep = useCallback(
    (q: Quest, stepId: number) => {
      if (steps.has(stepId)) {
        setStepIds((prev) => prev.filter((id) => id !== stepId))
        // A quest ticked as a whole stops being done once a step is unticked.
        setDoneIds((prev) => prev.filter((id) => id !== q.id))
      } else {
        setStepIds((prev) => [...prev, stepId])
        const list = details[q.id]?.steps ?? []
        if (list.length > 0 && list.every((s) => s.id === stepId || steps.has(s.id))) finishTimer(q)
      }
    },
    [steps, setStepIds, setDoneIds, details, finishTimer]
  )

  return {
    status,
    error,
    quests,
    details,
    items: list?.items ?? {},
    sync,
    syncing,
    pointsById,
    isDone,
    stats,
    pace,
    spread: paceSpread(pace),
    timers,
    startTimer,
    stopTimer,
    isStepDone,
    toggleQuest,
    toggleStep,
    reload: () => load(true)
  }
}
