/** A newer release than the running build (src-tauri/src/updates.rs). */
export interface UpdateInfo {
  version: string
  currentVersion: string
  /** Release notes (the GitHub release body). */
  notes: string | null
  date: string | null
}

export interface UpdateProgress {
  downloaded: number
  /** Null when the server sends no size. */
  total: number | null
}
