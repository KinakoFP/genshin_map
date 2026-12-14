import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AreaLabel, MapPoint } from '../../../shared/mapTypes'
import type { QuestDetails, QuestListPayload, QuestSyncProgress } from '../../../shared/questTypes'
import { buildQuests, matchQuestPoints, type Quest } from '../lib/quests'
import { usePersistentState } from './usePersistentState'
import { LANG } from './useMapData'
import type { GlobalPoint } from './useAllMapsData'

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

  const toggleQuest = useCallback(
    (q: Quest) => {
      const stepList = (details[q.id]?.steps ?? []).map((s) => s.id)
      if (isDone(q)) {
        setDoneIds((prev) => prev.filter((id) => id !== q.id))
        setStepIds((prev) => prev.filter((id) => !stepList.includes(id)))
      } else {
        setDoneIds((prev) => [...prev, q.id])
        setStepIds((prev) => [...new Set([...prev, ...stepList])])
      }
    },
    [details, isDone, setDoneIds, setStepIds]
  )

  const toggleStep = useCallback(
    (q: Quest, stepId: number) => {
      if (steps.has(stepId)) {
        setStepIds((prev) => prev.filter((id) => id !== stepId))
        // A quest ticked as a whole stops being done once a step is unticked.
        setDoneIds((prev) => prev.filter((id) => id !== q.id))
      } else setStepIds((prev) => [...prev, stepId])
    },
    [steps, setStepIds, setDoneIds]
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
    isStepDone,
    toggleQuest,
    toggleStep,
    reload: () => load(true)
  }
}
