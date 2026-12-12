import { useEffect, useState } from 'react'
import type { UpdateInfo, UpdateProgress } from '../../../shared/updateTypes'

type Phase = { kind: 'idle' } | { kind: 'downloading'; progress: UpdateProgress | null } | { kind: 'error'; message: string }

/** GitHub release notes are Markdown: keep the words, drop the markup. */
function plainNotes(notes: string): string {
  return notes
    .replace(/\r/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '· ')
    .trim()
}

/**
 * Checked once per launch (src-tauri/src/updates.rs, GitHub Releases): when
 * a newer signed release exists, offers it. "Plus tard" hides it until the
 * next launch; "Mettre à jour" downloads, installs and restarts the app.
 */
export function UpdateDialog({ hidden }: { hidden: boolean }) {
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })

  useEffect(() => {
    // Let the map load first; offline or rate-limited = no dialog.
    const t = setTimeout(() => {
      window.api
        .checkUpdate()
        .then(setUpdate)
        .catch(() => {})
    }, 1500)
    return () => clearTimeout(t)
  }, [])

  useEffect(
    () => window.api.onUpdateProgress((p) => setPhase({ kind: 'downloading', progress: p })),
    []
  )

  const busy = phase.kind === 'downloading'
  useEffect(() => {
    if (!update || dismissed || busy || hidden) return
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setDismissed(true)
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [update, dismissed, busy, hidden])

  if (!update || dismissed || hidden) return null

  const install = (): void => {
    setPhase({ kind: 'downloading', progress: null })
    window.api.installUpdate().catch((err: Error) => setPhase({ kind: 'error', message: err.message }))
  }

  const progress = phase.kind === 'downloading' ? phase.progress : null
  const pct = progress?.total ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100)) : null
  const notes = update.notes ? plainNotes(update.notes) : ''

  return (
    <div className="mini-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <div className="mini-dialog__panel update-dialog">
        <div className="update-dialog__head">
          <svg viewBox="0 0 64 64" width="34" height="34" aria-hidden="true">
            <rect x="2" y="2" width="60" height="60" rx="14" fill="#0e1114" stroke="rgba(216,199,160,0.4)" strokeWidth="1.5" />
            <circle cx="32" cy="32" r="19" fill="none" stroke="#d8c7a0" strokeWidth="2.2" />
            <path d="M32 8 L35.8 28.2 L56 32 L35.8 35.8 L32 56 L28.2 35.8 L8 32 L28.2 28.2 Z" fill="#d8c7a0" />
            <circle cx="32" cy="32" r="2.6" fill="#0e1114" />
          </svg>
          <div>
            <span className="eyebrow">Mise à jour disponible</span>
            <h2 id="update-title" className="mini-dialog__title update-dialog__title">
              Version {update.version}
            </h2>
          </div>
        </div>
        <p className="update-dialog__current">Vous utilisez la version {update.currentVersion}.</p>

        {notes && <div className="update-dialog__notes">{notes}</div>}

        {phase.kind === 'downloading' ? (
          <div className="update-dialog__progress" aria-live="polite">
            <span className="hairline" aria-hidden="true">
              <span style={{ width: `${pct ?? 8}%` }} />
            </span>
            <span className="update-dialog__status">
              {pct === 100
                ? 'Installation, l’application va redémarrer…'
                : pct !== null
                  ? `Téléchargement… ${pct} %`
                  : 'Téléchargement…'}
            </span>
          </div>
        ) : (
          <>
            {phase.kind === 'error' && (
              <p className="update-dialog__error" role="alert">
                La mise à jour a échoué : {phase.message}
              </p>
            )}
            <div className="update-dialog__actions">
              <button className="link-btn" onClick={() => setDismissed(true)}>
                Plus tard
              </button>
              <button className="btn-primary update-dialog__go" onClick={install} autoFocus>
                {phase.kind === 'error' ? 'Réessayer' : 'Mettre à jour'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
