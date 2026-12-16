import { useEffect, useMemo, useState } from 'react'
import type { Wish, WishBanner, WishHistory, WishImportEvent } from '../../../shared/wishTypes'
import { useBuildNames } from '../data/buildNamesStore'
import { usePersistentState } from '../hooks/usePersistentState'
import { iconUrl, type NameIndex } from '../lib/builds'
import { nameKey } from '../lib/talentPriority'
import { bannerStats, HARD_PITY, latestUid, type Outcome } from '../lib/wishStats'
import { PanelHead } from './PanelFrame'
import { WishImport } from './WishImport'

const BANNERS: { id: WishBanner; name: string }[] = [
  { id: '301', name: 'Personnage' },
  { id: '302', name: 'Arme' },
  { id: '200', name: 'Permanent' },
  { id: '500', name: 'Chronique' },
  { id: '100', name: 'Débutant' }
]
const OUTCOME: Record<Outcome, { char: string; weapon: string; tone: string }> = {
  won: { char: '50/50 gagné', weapon: 'arme vedette', tone: 'good' },
  lost: { char: '50/50 perdu', weapon: 'hors vedette', tone: 'bad' },
  sure: { char: 'garanti', weapon: 'garantie', tone: 'muted' },
  featured: { char: 'vedette', weapon: 'arme vedette', tone: 'muted' }
}
const PAGE = 60

function itemOf(name: string, idx: NameIndex | null): { name: string; icon: string | null } {
  const key = nameKey(name)
  const avatar = idx?.avatarByEn.get(key)
  if (idx && avatar) return idx.names.avatars[avatar]
  const weapon = idx?.weaponByEn.get(key)
  return idx && weapon ? idx.names.weapons[weapon] : { name, icon: null }
}

const day = (time: string): string => new Date(`${time.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR')

function Pity({ label, value, max, rank }: { label: string; value: number; max: number; rank: number }) {
  return (
    <div className={`wish-pity is-rank-${rank}`}>
      <span>{label}</span>
      <span className="wish-pity__bar">
        <span style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
      </span>
      <strong>
        {value}
        <small> / {max}</small>
      </strong>
    </div>
  )
}

function WishIcon({ wish, idx }: { wish: Wish; idx: NameIndex | null }) {
  const { icon } = itemOf(wish.name, idx)
  return icon ? (
    <img className={`wish-icon rank-${wish.rank}`} src={iconUrl(icon)} alt="" loading="lazy" />
  ) : (
    <span className={`wish-icon rank-${wish.rank}`} />
  )
}

/** « Mes vœux »: pity, 50/50 and every wish ever imported, by banner. */
export function WishesPanel({ onClose, progress }: { onClose: () => void; progress: WishImportEvent | null }) {
  const idx = useBuildNames()
  const [history, setHistory] = useState<WishHistory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = usePersistentState<string | null>('wishUid', null)
  const [banner, setBanner] = usePersistentState<WishBanner>('wishBanner', '301')
  const [importing, setImporting] = useState(false)
  const [all, setAll] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const busy = progress?.state === 'start' || progress?.state === 'reading'

  // Read again after each import, whatever its outcome: a part may be in.
  useEffect(() => {
    if (busy) return
    window.api.getWishes().then(
      (h) => {
        setHistory(h)
        setError(null)
      },
      (e) => setError(e.message)
    )
    if (progress?.state === 'done') {
      setPicked(progress.uid)
      setImporting(false)
    }
  }, [progress, busy])

  const uids = Object.keys(history?.accounts ?? {})
  const uid = history ? (picked && history.accounts[picked] ? picked : latestUid(history.accounts)) : null
  const account = uid ? history!.accounts[uid] : null
  const stats = useMemo(() => (account ? bannerStats(account, banner, history!.banners) : null), [account, banner, history])
  const rows = useMemo(
    () => (account?.wishes[banner] ?? []).filter((w) => all || w.rank >= 4).reverse(),
    [account, banner, all]
  )
  useEffect(() => setShown(PAGE), [banner, all, uid])
  const weapon = banner === '302'

  return (
    <section className="showcase plan wishes" aria-label="Mes vœux">
      <PanelHead panel="wishes" onClose={onClose} closeLabel="Fermer les vœux">
        <span className="showcase__title">Mes vœux</span>
      </PanelHead>
      <div className="showcase__scroll">
        {error && <p className="empty-note">{error}</p>}
        {progress && (
          <p className={`wish-status is-${progress.state}`} role="status">
            {progress.state === 'start' && 'Recherche de l’historique…'}
            {progress.state === 'reading' &&
              `Lecture : ${BANNERS.find((b) => b.id === progress.banner)?.name.toLowerCase()}, ${progress.count} vœux…`}
            {progress.state === 'done' &&
              (progress.added
                ? `${progress.added} nouveau${progress.added > 1 ? 'x' : ''} vœu${progress.added > 1 ? 'x' : ''} importé${progress.added > 1 ? 's' : ''}.`
                : 'Déjà à jour : aucun nouveau vœu.')}
            {progress.state === 'error' && progress.message}
          </p>
        )}
        {history && (!account || importing) && <WishImport progress={progress} busy={busy} />}
        {account && stats && (
          <>
            <div className="wish-account">
              {uids.length > 1 ? (
                <select value={uid!} onChange={(e) => setPicked(e.target.value)} aria-label="Compte">
                  {uids.map((u) => (
                    <option key={u} value={u}>
                      UID {u}
                    </option>
                  ))}
                </select>
              ) : (
                <span>UID {uid}</span>
              )}
              <span>· {new Date(account.updatedAt).toLocaleDateString('fr-FR')}</span>
              <button className="link-btn" onClick={() => setImporting((v) => !v)} aria-expanded={importing}>
                {importing ? 'Fermer l’import' : 'Mettre à jour'}
              </button>
            </div>
            <div className="text-tabs text-tabs--wrap" role="tablist" aria-label="Bannière">
              {BANNERS.filter((b) => b.id === '301' || b.id === banner || account.wishes[b.id]?.length).map((b) => (
                <button
                  key={b.id}
                  role="tab"
                  aria-selected={banner === b.id}
                  className={`text-tab${banner === b.id ? ' is-active' : ''}`}
                  onClick={() => setBanner(b.id)}
                >
                  {b.name}
                  <span className="text-tab__count">{account.wishes[b.id]?.length ?? 0}</span>
                </button>
              ))}
            </div>
            <section className="build-block">
              <Pity label="Pity 5★" value={stats.pity5} max={HARD_PITY[banner]} rank={5} />
              <Pity label="Pity 4★" value={stats.pity4} max={10} rank={4} />
              {stats.guaranteed !== null && (
                <p className={`primo-verdict${stats.guaranteed ? ' is-ok' : ''}`}>
                  {weapon
                    ? stats.guaranteed
                      ? 'Ta prochaine arme 5★ est une arme vedette, garantie.'
                      : 'Ta prochaine arme 5★ a 75 % de chances d’être une arme vedette.'
                    : stats.guaranteed
                      ? 'Ton prochain 5★ est le perso vedette, garanti.'
                      : 'Ton prochain 5★ se joue au 50/50.'}
                </p>
              )}
              <ul className="wish-figures">
                <li>
                  <strong>{stats.total.toLocaleString('fr-FR')}</strong> vœux
                </li>
                <li>
                  <strong>{stats.fives.length}</strong> 5★
                </li>
                <li>
                  <strong>{stats.fours}</strong> 4★
                </li>
                {stats.average !== null && (
                  <li>
                    <strong>{stats.average.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}</strong> pity moyenne
                  </li>
                )}
                {stats.won + stats.lost > 0 && (
                  <li>
                    <strong>
                      {stats.won} / {stats.won + stats.lost}
                    </strong>{' '}
                    {weapon ? 'vedettes' : '50/50 gagnés'}
                  </li>
                )}
              </ul>
            </section>
            {stats.fives.length > 0 && (
              <section className="build-block">
                <header className="build-block__head">
                  <span className="eyebrow">Tes 5★</span>
                </header>
                <ul className="wish-list">
                  {stats.fives.map((f) => {
                    const tone = f.pity >= HARD_PITY[banner] * 0.82 ? 'bad' : f.pity <= HARD_PITY[banner] * 0.55 ? 'good' : 'ok'
                    return (
                      <li key={f.wish.id}>
                        <WishIcon wish={f.wish} idx={idx} />
                        <span className="wish-list__main">
                          <span>{itemOf(f.wish.name, idx).name}</span>
                          <small>
                            {day(f.wish.time)}
                            {f.outcome && (
                              <span className={`is-${OUTCOME[f.outcome].tone}`}> · {OUTCOME[f.outcome][weapon ? 'weapon' : 'char']}</span>
                            )}
                          </small>
                        </span>
                        <strong
                          className={`is-${tone}`}
                          title={f.atLeast ? 'Premier 5★ connu : des vœux plus anciens peuvent manquer' : `Obtenu au vœu ${f.pity}`}
                        >
                          {f.atLeast && '≥ '}
                          {f.pity}
                        </strong>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
            <section className="build-block">
              <header className="build-block__head">
                <span className="eyebrow">Historique</span>
                <button className="link-btn" onClick={() => setAll((v) => !v)} aria-pressed={all}>
                  {all ? 'Masquer les 3★' : 'Voir aussi les 3★'}
                </button>
              </header>
              {rows.length ? (
                <ul className="wish-rows">
                  {rows.slice(0, shown).map((w) => (
                    <li key={w.id} className={`is-rank-${w.rank}`}>
                      <span>{itemOf(w.name, idx).name}</span>
                      <small>
                        {day(w.time)} {w.time.slice(11, 16)}
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="build-note">Aucun vœu sur cette bannière.</p>
              )}
              {rows.length > shown && (
                <button className="link-btn" onClick={() => setShown((n) => n + PAGE)}>
                  Voir plus ({rows.length - shown})
                </button>
              )}
            </section>
            <p className="build-source">
              HoYoverse efface les vœux après environ 6 mois : importe de temps en temps, Astrolabe garde tout sur ce PC. Dates
              des bannières : paimon.moe.
            </p>
          </>
        )}
      </div>
    </section>
  )
}

/** Where an import stands, whoever started it (this window, another, a terminal). */
export function useWishImport(onTerminal?: () => void): WishImportEvent | null {
  const [progress, setProgress] = useState<WishImportEvent | null>(null)
  useEffect(
    () =>
      window.api.onWishImport((e) => {
        setProgress(e)
        if (e.state === 'start' && e.origin === 'terminal') onTerminal?.()
      }),
    [onTerminal]
  )
  return progress
}
