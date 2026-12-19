import type { RawStep } from './lib/questStory'
import type { MapDataWire, MapNotice, PointInfo } from '../../shared/mapTypes'
import type { CharacterDataPayload, TalentSheetsPayload } from '../../shared/characterTypes'
import type { UpdateInfo, UpdateProgress } from '../../shared/updateTypes'
import type { QuestDetails, QuestListPayload, QuestSyncProgress } from '../../shared/questTypes'
import type { WishHistory, WishImportEvent, WishSource } from '../../shared/wishTypes'
import type { Banner, BuildNames, ConstellationData, PromoCode, Showcase, MemberBuild, TeamSims, TeamsPayload, WeaponSim } from '../../shared/buildTypes'

/** The app's bridge to the Rust side, installed by lib/tauriApi.ts (one Tauri command each). */
/** PlayStation controller (src-tauri/src/gamepad.rs). */
export interface GamepadStatus {
  enabled: boolean
  /** Controller name when one is connected. */
  connected: string | null
  /** PS button pressed: the controller drives the map. */
  mapMode: boolean
  /** Label of the window it drives, and how many windows there are. */
  window: string
  windows: number
}

/** Panels that can live in a window of their own (src-tauri/src/panels.rs). */
export type PanelName = 'showcase' | 'plan' | 'primo' | 'codes' | 'wishes' | 'prefarm'
export interface Detached {
  panels: PanelName[]
  mainVisible: boolean
}
/** What a detached panel asks of the map. */
export type MainAction =
  | { kind: 'route'; labelIds: number[]; targets: Record<number, number> }
  | { kind: 'labels'; labelIds: number[] }

export type PadButton =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'cross'
  | 'circle'
  | 'square'
  | 'triangle'
  | 'l1'
  | 'r1'
  | 'l2'
  | 'r2'
  /** The held d-pad direction was let go. */
  | 'release'

export interface Api {
  getMapData: (lang: string, forceRefresh?: boolean, mapId?: number) => Promise<MapDataWire>
  getCharacterData: (forceRefresh?: boolean) => Promise<CharacterDataPayload>
  /** Community build sheet (talent priorities), raw CSV per element: see lib/talentPriority.ts. */
  getTalentSheets: (forceRefresh?: boolean) => Promise<TalentSheetsPayload>
  /** Character, weapon and set names (French + English), see src-tauri/src/builds.rs. */
  getBuildNames: () => Promise<BuildNames>
  /** A player's in-game showcase, from Enka.Network. */
  getShowcase: (uid: string, forceRefresh?: boolean) => Promise<Showcase>
  /** A weapon's level-90 stats and passive, for the showcase simulator. */
  getWeaponSim: (id: number) => Promise<WeaponSim>
  getGamepadStatus: () => Promise<GamepadStatus>
  /** Best teams of a character (genshin-builds.com), by its English name. */
  getTeams: (nameEn: string) => Promise<TeamsPayload>
  /** Published gcsim simulations including this character (KQM Sim Database), by gcsim name. */
  getTeamSims: (name: string) => Promise<TeamSims>
  getMemberBuild: (nameEn: string) => Promise<MemberBuild>
  /** Wishes imported so far, and the past banners to read them by (src-tauri/src/wishes.rs). */
  getWishes: () => Promise<WishHistory>
  /** Steps, result and failures come as `onWishImport` events too, in every window. */
  importWishes: (source: WishSource, value?: string) => Promise<void>
  onWishImport: (callback: (e: WishImportEvent) => void) => () => void
  /** A copied history page is in the clipboard. */
  wishLinkCopied: () => Promise<boolean>
  /** The same import as a terminal command, and opening PowerShell with it. */
  wishCommand: (clipboard: boolean) => Promise<string>
  runWishCommand: (clipboard: boolean) => Promise<void>
  /** Active promo codes (hoyo-codes.seria.moe), cached an hour unless forced. */
  getCodes: (force?: boolean) => Promise<{ fetchedAt: number; codes: PromoCode[] }>
  /** Current wish banners (api.ennead.cc), cached an hour. */
  getBanners: () => Promise<{ fetchedAt: number; banners: Banner[] }>
  /** A character's constellations and talent scaling (Project Amber). */
  getConstellations: (avatarId: number) => Promise<ConstellationData>
  /** Opens HoYoverse's gift page with the code filled in. */
  redeemCode: (code: string) => Promise<void>
  setGamepadEnabled: (enabled: boolean) => void
  onGamepadStatus: (callback: (status: GamepadStatus) => void) => () => void
  /** Buttons while the controller drives the app; `repeat` for a held direction. */
  onGamepadButton: (callback: (press: { button: PadButton; repeat: boolean }) => void) => () => void
  /** The controller is in the menus (longer idle time) or back on the map. */
  setGamepadMenu: (open: boolean) => void
  /** Gives the buttons back to the game. */
  leaveGamepadMode: () => void
  /** Sends the buttons to another window, shown if it was hidden. */
  focusPadWindow: (label: string) => void
  /** On to the next (or previous) window. */
  nextPadWindow: (by: 1 | -1) => void
  /** This window's label: 'main' or 'panel-…'. */
  windowLabel: () => string
  getDetached: () => Promise<Detached>
  onDetachedChange: (callback: (d: Detached) => void) => () => void
  /** Puts a panel in its own window, hiding the main one unless `keepMain`. */
  detachPanel: (panel: PanelName, keepMain: boolean) => Promise<void>
  closePanel: (panel: PanelName) => void
  /** Back into the main window. */
  attachPanel: (panel: PanelName) => void
  onAttachPanel: (callback: (panel: PanelName) => void) => () => void
  setMainVisible: (visible: boolean) => void
  mainAction: (action: MainAction) => void
  onMainAction: (callback: (action: MainAction) => void) => () => void
  /** Points ticked in the main window, while the pre-farm is detached. */
  onCollectedChange: (callback: (ids: number[]) => void) => () => void
  /** Right stick in map mode, about 30 times a second: -1…1 on each axis, zero once let go. */
  onGamepadPan: (callback: (delta: { x: number; y: number }) => void) => () => void
  /** Alt+B from the game: open (or close) « Ma vitrine ». */
  onBuildShortcut: (callback: () => void) => () => void
  getPointInfo: (pointId: number, lang: string, mapId?: number) => Promise<PointInfo>
  /** The official map's announcements, newest first. */
  /** Quest guide (Project Amber), cached 24h. */
  getQuestList: (forceRefresh?: boolean) => Promise<QuestListPayload>
  /** Steps and rewards synced so far. */
  getQuestDetails: () => Promise<QuestDetails>
  /** Fetches the missing ones (progress on onQuestSync), returns them all. */
  syncQuestDetails: (ids: number[]) => Promise<QuestDetails>
  /** Every scene and line of a quest, fetched when it is opened. */
  getQuestStory: (id: number) => Promise<Record<string, RawStep>>
  /** The wiki's summary of a quest (English), null when it has none. */
  getQuestSummary: (route: string) => Promise<{ title: string; html: string } | null>
  /** Notes of the map's quest points, to place quests: { pointId: text }. */
  getQuestPointNotes: (pointIds: number[], lang: string, mapId?: number) => Promise<Record<string, string>>
  onQuestSync: (callback: (p: QuestSyncProgress) => void) => () => void
  /** Opens a genshin-impact.fandom.com page in the browser. */
  openWiki: (url: string) => Promise<void>
  getMapNotices: (lang: string) => Promise<MapNotice[]>
  setMinimapMode: (enabled: boolean) => void
  onMinimapChange: (callback: (enabled: boolean) => void) => () => void
  /** Alt+M (a global shortcut) while full size. */
  onMinimapRequest: (callback: () => void) => () => void
  /** Alt+→ / Alt+← / Alt+↓ pressed anywhere, even in the game. */
  onRouteShortcut: (callback: (action: 'next' | 'prev' | 'done') => void) => () => void
  /** The overlay takes the keyboard while a text field is used. */
  setKeyboardFocus: (enabled: boolean) => void
  checkUpdate: () => Promise<UpdateInfo | null>
  /** The running version and its GitHub release notes. */
  getReleaseNotes: () => Promise<{ version: string; notes: string | null }>
  installUpdate: () => Promise<void>
  onUpdateProgress: (callback: (p: UpdateProgress) => void) => () => void
  getCollected: () => Promise<number[]>
  toggleCollected: (pointId: number) => Promise<number[]>
  resetLabels: (labelIds: number[], lang: string, mapId?: number) => Promise<number[]>
  getTileOverrides: (mapId: number) => Promise<Record<string, string>>
  getTileOverridesDir: (mapId: number) => Promise<string>
  openTileOverridesDir: (mapId: number) => Promise<void>
  toggleOverlayInteractive: () => void
  minimizeWindow: () => void
  closeWindow: () => void
  onFocusChange: (callback: (interactive: boolean) => void) => () => void
}

declare global {
  interface Window {
    api: Api
  }
}
