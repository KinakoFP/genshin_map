import type { UpdateProgress } from '../../../shared/updateTypes'
import type { QuestSyncProgress } from '../../../shared/questTypes'
import type { WishImportEvent } from '../../../shared/wishTypes'
import type { Detached, GamepadStatus, MainAction, PadButton, PanelName } from '../api'

// Installs `window.api` (see api.d.ts) on top of the Tauri commands and
// events defined in src-tauri/src/main.rs.
interface TauriGlobal {
  core: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> }
  event: { listen: (name: string, cb: (e: { payload: unknown }) => void) => Promise<() => void> }
  window: { getCurrentWindow: () => { label: string; startDragging: () => Promise<void> } }
}

export function installTauriApi(): void {
  const tauri = (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__
  if (window.api || !tauri) return

  // Rust commands reject with a plain string; the UI reads `err.message`.
  const call = <T>(cmd: string, args?: Record<string, unknown>): Promise<T> =>
    tauri.core.invoke(cmd, args).then(
      (v) => v as T,
      (e) => Promise.reject(new Error(String(e)))
    )

  const label = tauri.window.getCurrentWindow().label
  const on = <T>(name: string, callback: (payload: T) => void): (() => void) => {
    const unlisten = tauri.event.listen(name, (e) => callback(e.payload as T))
    return () => void unlisten.then((fn) => fn())
  }
  // Controller events name the window they are for.
  const here = <T extends { window: string }>(callback: (payload: T) => void) => (p: T): void => {
    if (p.window === label) callback(p)
  }

  const api: Window['api'] = {
    getMapData: (lang, forceRefresh = false, mapId) => call('get_map_data', { lang, forceRefresh, mapId }),
    getCharacterData: (forceRefresh = false) => call('get_character_data', { forceRefresh }),
    getTalentSheets: (forceRefresh = false) => call('get_talent_sheets', { forceRefresh }),
    getBuildNames: () => call('get_build_names'),
    getShowcase: (uid: string, forceRefresh = false) => call('get_showcase', { uid, forceRefresh }),
    getWeaponSim: (id: number) => call('get_weapon_sim', { id }),
    getGamepadStatus: () => call('get_gamepad_status'),
    getTeams: (nameEn: string) => call('get_teams', { nameEn }),
    getTeamSims: (name: string) => call('get_team_sims', { name }),
    getMemberBuild: (nameEn: string) => call('get_member_build', { nameEn }),
    getCodes: (force = false) => call('get_codes', { force }),
    getConstellations: (avatarId: number) => call('get_constellations', { avatarId }),
    getBanners: () => call('get_banners'),
    redeemCode: (code: string) => call('redeem_code', { code }),
    setGamepadEnabled: (enabled: boolean) => void call('set_gamepad_enabled', { enabled }),
    onGamepadStatus: (callback) => on<GamepadStatus>('gamepad-status', callback),
    setGamepadMenu: (open) => void call('set_gamepad_menu', { open }),
    leaveGamepadMode: () => void call('leave_gamepad_mode'),
    focusPadWindow: (to) => void call('focus_pad_window', { label: to }),
    nextPadWindow: (by) => void call('next_pad_window', { by }),
    windowLabel: () => label,
    getWishes: () => call('get_wishes'),
    importWishes: (source, value) => call('import_wishes', { source, value }),
    onWishImport: (callback) => on<WishImportEvent>('wishes-import', callback),
    wishLinkCopied: () => call('wish_link_copied'),
    wishCommand: (clipboard) => call('wish_command', { clipboard }),
    runWishCommand: (clipboard) => call('run_wish_command', { clipboard }),
    getDetached: () => call('get_detached'),
    onDetachedChange: (callback) => on<Detached>('detached-change', callback),
    detachPanel: (panel, keepMain) => call('detach_panel', { panel, keepMain }),
    closePanel: (panel) => void call('close_panel', { panel }),
    attachPanel: (panel) => void call('attach_panel', { panel }),
    onAttachPanel: (callback) => on<PanelName>('attach-panel', callback),
    setMainVisible: (visible) => void call('set_main_visible', { visible }),
    mainAction: (action) => void call('main_action', { action }),
    onMainAction: (callback) => on<MainAction>('main-action', callback),
    onCollectedChange: (callback) => on<number[]>('collected-change', callback),
    onGamepadButton: (callback) =>
      on('gamepad-button', here<{ button: PadButton; repeat: boolean; window: string }>(callback)),
    onGamepadPan: (callback) => on('gamepad-pan', here<{ x: number; y: number; window: string }>(callback)),
    onBuildShortcut: (callback: () => void) => {
      const unlisten = tauri.event.listen('build-shortcut', () => callback())
      return () => void unlisten.then((fn) => fn())
    },
    getPointInfo: (pointId, lang, mapId) => call('get_point_info', { pointId, lang, mapId }),
    getMapNotices: (lang) => call('get_map_notices', { lang }),
    getQuestList: (forceRefresh = false) => call('get_quest_list', { forceRefresh }),
    getQuestDetails: () => call('get_quest_details'),
    syncQuestDetails: (ids) => call('sync_quest_details', { ids }),
    getQuestStory: (id) => call('get_quest_story', { id }),
    getQuestSummary: (route) => call('get_quest_summary', { route }),
    getQuestPointNotes: (pointIds, lang, mapId) => call('get_quest_point_notes', { pointIds, lang, mapId }),
    onQuestSync: (callback) => {
      const unlisten = tauri.event.listen('quest-sync', (e) => callback(e.payload as QuestSyncProgress))
      return () => void unlisten.then((fn) => fn())
    },
    openWiki: (url) => call('open_wiki', { url }),
    setMinimapMode: (enabled) => void call('set_minimap_mode', { enabled }),
    onMinimapChange: (callback) => {
      const unlisten = tauri.event.listen('minimap-change', (e) => callback(e.payload as boolean))
      return () => void unlisten.then((fn) => fn())
    },
    onMinimapRequest: (callback) => {
      const unlisten = tauri.event.listen('minimap-request', () => callback())
      return () => void unlisten.then((fn) => fn())
    },
    onRouteShortcut: (callback) => {
      const unlisten = tauri.event.listen('route-shortcut', (e) => callback(e.payload as 'next' | 'prev' | 'done'))
      return () => void unlisten.then((fn) => fn())
    },
    setKeyboardFocus: (enabled) => void call('set_keyboard_focus', { enabled }),
    checkUpdate: () => call('check_update'),
    getReleaseNotes: () => call('get_release_notes'),
    installUpdate: () => call('install_update'),
    onUpdateProgress: (callback) => {
      const unlisten = tauri.event.listen('update-progress', (e) => callback(e.payload as UpdateProgress))
      return () => void unlisten.then((fn) => fn())
    },
    getCollected: () => call('get_collected'),
    toggleCollected: (pointId) => call('toggle_collected', { pointId }),
    resetLabels: (labelIds, lang, mapId) => call('reset_labels', { labelIds, lang, mapId }),
    getTileOverrides: (mapId) => call('get_tile_overrides', { mapId }),
    getTileOverridesDir: (mapId) => call('get_tile_overrides_dir', { mapId }),
    openTileOverridesDir: (mapId) => call('open_tile_overrides_dir', { mapId }),
    toggleOverlayInteractive: () => void call('toggle_overlay_interactive'),
    minimizeWindow: () => void call('minimize_window'),
    closeWindow: () => void call('close_window'),
    onFocusChange: (callback) => {
      const unlisten = tauri.event.listen('overlay-focus-change', (e) => callback(e.payload as boolean))
      return () => void unlisten.then((fn) => fn())
    }
  }
  window.api = api

  // The window never activates on click (so a fullscreen game stays in front,
  // see overlay.rs), which also means no keyboard: clicking a text field
  // takes it, clicking anything else or Escape gives it back to the game.
  let keyboard = false
  const setKeyboard = (enabled: boolean): void => {
    if (enabled === keyboard) return
    keyboard = enabled
    api.setKeyboardFocus(enabled)
  }
  const typesText = (el: EventTarget | null): boolean =>
    !!(el as HTMLElement | null)?.closest?.(
      'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]), textarea, select, [contenteditable="true"]'
    )
  document.addEventListener('pointerdown', (e) => setKeyboard(typesText(e.target)), true)
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && keyboard) {
        ;(document.activeElement as HTMLElement | null)?.blur()
        setKeyboard(false)
      }
    },
    true
  )

  // Frameless window: start a native window drag when the empty top band
  // (.app-drag-region) is grabbed.
  document.addEventListener('mousedown', (e) => {
    const el = e.target as HTMLElement | null
    if (e.button === 0 && el?.closest('.app-drag-region, .panel-window .panel-drag') && !el.closest('button, input, select, a, label')) {
      void tauri.window.getCurrentWindow().startDragging()
    }
  })
}
