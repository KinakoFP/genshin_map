import { useCallback, useEffect, useMemo, useState } from 'react'
import type { GamepadStatus, PanelName } from './api'
import { DetachedPanel, PanelHead } from './components/PanelFrame'
import { ShowcasePanel } from './components/ShowcasePanel'
import { DailyPlan } from './components/DailyPlan'
import { PrimoCalculator } from './components/PrimoCalculator'
import { CodesPanel } from './components/CodesPanel'
import { useWishImport, WishesPanel } from './components/WishesPanel'
import { PrefarmPanel } from './components/PrefarmPanel'
import { PadNavigator } from './components/PadNavigator'
import { refreshCharacterData, useCharacterDataVersion } from './data/characterStore'
import { refreshTalentGuides } from './data/talentPriorityStore'
import { useAllMapsData } from './hooks/useAllMapsData'
import { LANG } from './hooks/useMapData'
import { usePersistentState } from './hooks/usePersistentState'
import { loadMap } from './lib/mapData'
import { splitWorldBosses } from './lib/labelTreeTransform'
import { TEYVAT_MAP_ID, type MapLabelNode } from '../../shared/mapTypes'

const NO_ROUTE: number[] = []

/** The pre-farm list away from the map: routes are handed to the main window. */
function PrefarmWindow({ onClose }: { onClose: () => void }) {
  const { pointsByLabel } = useAllMapsData()
  const version = useCharacterDataVersion()
  const [tree, setTree] = useState<MapLabelNode[]>([])
  useEffect(() => void loadMap(LANG, TEYVAT_MAP_ID).then((d) => setTree(d.labelTree), () => {}), [])
  // World bosses are derived from character data too.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const labelTree = useMemo(() => splitWorldBosses(tree), [tree, version])
  const [collected, setCollected] = useState<Set<number>>(new Set())
  useEffect(() => {
    const store = (ids: number[]): void => setCollected(new Set(ids))
    window.api.getCollected().then(store, () => {})
    return window.api.onCollectedChange(store)
  }, [])
  return (
    <section className="showcase" aria-label="Pré-farm">
      <PanelHead panel="prefarm" onClose={onClose} closeLabel="Fermer le pré-farm">
        <span className="showcase__title">Pré-farm</span>
      </PanelHead>
      <div className="showcase__scroll">
        <PrefarmPanel
          labelTree={labelTree}
          collected={collected}
          globalPointsByLabel={pointsByLabel}
          routeLabelIds={NO_ROUTE}
          onStartFarmRoute={(labelIds, targets) => window.api.mainAction({ kind: 'route', labelIds, targets })}
          onShowLabels={(labelIds) => window.api.mainAction({ kind: 'labels', labelIds })}
        />
      </div>
    </section>
  )
}

function PlanWindow({ onClose }: { onClose: () => void }) {
  const [team] = usePersistentState<string[]>('team', [])
  const [weapons] = usePersistentState<string[]>('weapons', [])
  return <DailyPlan teamNames={team} weaponNames={weapons} onClose={onClose} />
}

function WishesWindow({ onClose }: { onClose: () => void }) {
  return <WishesPanel onClose={onClose} progress={useWishImport()} />
}

/** One detached panel, alone in its window: none of the map is loaded here. */
export default function PanelWindow({ panel }: { panel: PanelName }) {
  useEffect(() => {
    void refreshCharacterData()
    void refreshTalentGuides()
  }, [])
  const [opacity] = usePersistentState('opacity', 1)
  const [interactive, setInteractive] = useState(true)
  useEffect(() => window.api.onFocusChange(setInteractive), [])
  const [gamepad, setGamepad] = useState<GamepadStatus | null>(null)
  useEffect(() => {
    window.api.getGamepadStatus().then(setGamepad, () => {})
    return window.api.onGamepadStatus(setGamepad)
  }, [])
  const driven = !!gamepad?.mapMode && gamepad.window === window.api.windowLabel()
  const onMenu = useCallback((open: boolean) => driven && window.api.setGamepadMenu(open), [driven])
  const close = useCallback(() => window.api.closePanel(panel), [panel])
  return (
    <DetachedPanel.Provider value={panel}>
      <div className={`panel-window${interactive ? '' : ' app--passthrough'}`} style={{ opacity }}>
        {panel === 'showcase' && <ShowcasePanel onClose={close} />}
        {panel === 'plan' && <PlanWindow onClose={close} />}
        {panel === 'primo' && <PrimoCalculator onClose={close} />}
        {panel === 'codes' && <CodesPanel onClose={close} />}
        {panel === 'wishes' && <WishesWindow onClose={close} />}
        {panel === 'prefarm' && <PrefarmWindow onClose={close} />}
        <PadNavigator active={driven} windows={gamepad?.windows ?? 1} onMenuChange={onMenu} />
      </div>
    </DetachedPanel.Provider>
  )
}
