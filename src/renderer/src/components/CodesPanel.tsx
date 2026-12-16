import { useEffect, useState } from 'react'
import type { PromoCode } from '../../../shared/buildTypes'
import { usePersistentState } from '../hooks/usePersistentState'
import { iconUrl } from '../lib/builds'
import { PanelHead } from './PanelFrame'

/**
 * « Codes d'échange »: the codes still active, with their rewards. « Échanger »
 * opens HoYoverse's gift page with the code filled in; codes ticked as used
 * are kept apart.
 */
export function CodesPanel({ onClose, onUnused }: { onClose: () => void; onUnused?: (n: number) => void }) {
  const [state, setState] = useState<{ codes?: PromoCode[]; error?: string; loading: boolean }>({ loading: true })
  const [used, setUsed] = usePersistentState<string[]>('usedCodes', [])
  const [copied, setCopied] = useState<string | null>(null)

  const load = (force: boolean): void => {
    setState((s) => ({ ...s, loading: true, error: undefined }))
    window.api.getCodes(force).then(
      (d) => setState({ codes: d.codes, loading: false }),
      (e) => setState((s) => ({ ...s, loading: false, error: String(e) }))
    )
  }
  useEffect(() => load(false), [])

  const codes = state.codes ?? []
  const fresh = codes.filter((c) => !used.includes(c.code))
  const done = codes.filter((c) => used.includes(c.code))
  useEffect(() => {
    if (state.codes) onUnused?.(fresh.length)
  }, [state.codes, used])

  const toggle = (code: string): void =>
    setUsed(used.includes(code) ? used.filter((c) => c !== code) : [...used.filter((c) => codes.some((x) => x.code === c)), code])
  const copy = (code: string): void => {
    navigator.clipboard?.writeText(code).then(() => {
      setCopied(code)
      setTimeout(() => setCopied((c) => (c === code ? null : c)), 1500)
    })
  }

  const row = (c: PromoCode, isUsed: boolean) => (
    <li key={c.code} className={`code-row${isUsed ? ' is-used' : ''}`}>
      <label className="code-row__check" title={isUsed ? 'Marquer comme pas encore utilisé' : 'Marquer comme utilisé'}>
        <input type="checkbox" checked={isUsed} onChange={() => toggle(c.code)} />
      </label>
      <div className="code-row__main">
        <button className="code-row__code" onClick={() => copy(c.code)} title="Copier le code">
          <span className="code-row__text">{c.code}</span>
          {copied === c.code && <span className="code-row__copied">copié</span>}
        </button>
        <span className="code-row__rewards">
          {c.rewards.map((r, i) => (
            <span key={i} className="code-reward" title={r.name}>
              {r.icon && <img src={iconUrl(r.icon)} alt="" />}
              {r.count !== null && `${r.count.toLocaleString('fr-FR')} × `}
              {r.name}
            </span>
          ))}
        </span>
      </div>
      {!isUsed && (
        <button
          className="outline-btn code-row__redeem"
          onClick={() => {
            window.api.redeemCode(c.code).catch(() => {})
            toggle(c.code)
          }}
          title="Ouvre la page d'échange officielle avec le code rempli"
        >
          Échanger
        </button>
      )}
    </li>
  )

  return (
    <section className="showcase plan codes" aria-label="Codes d'échange">
      <PanelHead panel="codes" onClose={onClose} closeLabel="Fermer les codes">
        <span className="showcase__title">
          Codes d’échange{' '}
          <button
            className="ghost-btn ghost-btn--sm"
            onClick={() => load(true)}
            disabled={state.loading}
            title="Recharger"
            aria-label="Recharger les codes"
          >
            ↻
          </button>
        </span>
      </PanelHead>
      <div className="showcase__scroll">
        {state.error && <p className="empty-note">{state.error}</p>}
        {state.loading && !state.codes && <p className="empty-note">Chargement des codes…</p>}
        {state.codes && (
          <>
            <section className="build-block">
              <header className="build-block__head">
                <span className="eyebrow">À utiliser</span>
                <span className="build-block__hint">{fresh.length ? `${fresh.length} code${fresh.length > 1 ? 's' : ''}` : 'tout est fait'}</span>
              </header>
              {fresh.length ? (
                <ul className="code-list">{fresh.map((c) => row(c, false))}</ul>
              ) : (
                <p className="build-note">Tu as utilisé tous les codes actifs.</p>
              )}
            </section>
            {done.length > 0 && (
              <section className="build-block">
                <header className="build-block__head">
                  <span className="eyebrow">Déjà utilisés</span>
                </header>
                <ul className="code-list">{done.map((c) => row(c, true))}</ul>
              </section>
            )}
            <p className="build-source">
              Codes : hoyo-codes.seria.moe · « Échanger » ouvre genshin.hoyoverse.com, où tu te connectes. En jeu :
              Paramètres → Compte → Échanger un code.
            </p>
          </>
        )}
      </div>
    </section>
  )
}
