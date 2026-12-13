import type { MapDataPayload, MapNotice, PointInfo } from '../../shared/mapTypes'
import type { CharacterDataPayload, TalentSheetsPayload } from '../../shared/characterTypes'
import type { UpdateInfo, UpdateProgress } from '../../shared/updateTypes'

/** The app's bridge to the Rust side, installed by lib/tauriApi.ts (one Tauri command each). */
export interface Api {
  getMapData: (lang: string, forceRefresh?: boolean, mapId?: number) => Promise<MapDataPayload>
  getCharacterData: (forceRefresh?: boolean) => Promise<CharacterDataPayload>
  /** Community build sheet (talent priorities), raw CSV per element: see lib/talentPriority.ts. */
  getTalentSheets: (forceRefresh?: boolean) => Promise<TalentSheetsPayload>
  getPointInfo: (pointId: number, lang: string, mapId?: number) => Promise<PointInfo>
  /** The official map's announcements, newest first. */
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
