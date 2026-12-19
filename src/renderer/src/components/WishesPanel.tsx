import { useEffect, useMemo, useState } from 'react'
import type { Wish, WishAccount, WishBanner, WishHistory, WishImportEvent } from '../../../shared/wishTypes'
import { useBuildNames } from '../data/buildNamesStore'
import { usePersistentState } from '../hooks/usePersistentState'
import { wishItem } from '../lib/wishItems'
import { bannerStats, HARD_PITY, latestUid } from '../lib/wishStats'
import { PanelHead } from './PanelFrame'
import { FiveStarCards, WishLuck, WishSituation } from './WishCards'
import { iconUrl } from '../lib/builds'
import { WishImport } from './WishImport'

const BANNERS: { id: WishBanner; name: string }[] = [
  { id: '301', name: 'Personnage' },
  { id: '302', name: 'Arme' },
  { id: '200', name: 'Permanent' },
  { id: '500', name: 'Chronique' },
  { id: '100', name: 'Débutant' }
]
const PAGE = 60
const day = (time: string): string => new Date(`${time.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR')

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
            <WishKeeping account={account} />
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
            <WishSituation kind={banner} stats={stats} idx={idx} />
            <section className="build-block">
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
            <WishLuck kind={banner} stats={stats} />
            {stats.fives.length > 0 && <FiveStarCards key={`${uid}${banner}`} kind={banner} fives={stats.fives} idx={idx} />}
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
                      <span className="wish-rows__item">
                        {w.rank === 5 && wishItem(w.name, idx).icon && (
                          <img
                            className="wish-rows__face"
                            src={iconUrl(wishItem(w.name, idx).icon!)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                        )}
                        {wishItem(w.name, idx).name}
                      </span>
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
              HoYoverse efface les vœux après 6 mois ; Astrolabe garde tout sur ce PC, et chaque import n’ajoute que les vœux
              qu’il ne connaît pas encore. Dates des bannières : paimon.moe.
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

const DAY = 86400000
const dateFr = (d: Date): string => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
/** HoYoverse's « 2026-12-16 02:03:04 », read as a date. */
const wishDate = (time: string): Date => new Date(time.replace(' ', 'T'))

/**
 * How much history is kept on this PC, by when to import again so nothing is
 * lost (HoYoverse shows the last 6 months), and the stretches it had already
 * forgotten at an import.
 */
function WishKeeping({ account }: { account: WishAccount }) {
  const all = Object.values(account.wishes).flatMap((list) => list ?? [])
  if (all.length === 0) return null
  const times = all.map((w) => w.time).sort()
  const first = wishDate(times[0])
  const last = wishDate(times[times.length - 1])
  const months = Math.max(1, Math.round((last.getTime() - first.getTime()) / (30.44 * DAY)))
  const deadline = new Date(account.updatedAt)
  deadline.setMonth(deadline.getMonth() + 6)
  const left = Math.ceil((deadline.getTime() - Date.now()) / DAY)
  const gaps = account.gaps ?? []
  return (
    <div className="wish-keep">
      <p>
        Historique gardé du {dateFr(first)} au {dateFr(last)}, soit {months} mois
        {months > 6 ? ' (plus que ce que HoYoverse montre)' : ''}.
      </p>
      <p className={left <= 0 ? 'is-late' : left <= 30 ? 'is-soon' : undefined}>
        {left <= 0
          ? `Dernier import il y a plus de 6 mois : des vœux faits juste après ont pu être effacés par HoYoverse. Importe dès que possible.`
          : `Importe avant le ${dateFr(deadline)} pour ne rien perdre${left <= 30 ? ` (dans ${left} jour${left > 1 ? 's' : ''})` : ''}.`}
      </p>
      {gaps.map((g, i) => (
        <p key={i} className="is-late">
          Trou possible ({BANNERS.find((b) => b.id === g.banner)?.name.toLowerCase() ?? g.banner}) entre le{' '}
          {dateFr(wishDate(g.after))} et le {dateFr(wishDate(g.before))} : HoYoverse avait déjà effacé ces vœux à
          l’import. Le pity et les 50/50 juste après peuvent être faux.
        </p>
      ))}
    </div>
  )
}
