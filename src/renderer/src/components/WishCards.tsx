import { useState, type CSSProperties } from 'react'
import type { WishBanner } from '../../../shared/wishTypes'
import { GAME_ELEMENT_COLOR, iconUrl, splashUrl, type NameIndex } from '../lib/builds'
import { CHARACTER_WIN, percent, RADIANCE_STREAK } from '../lib/gacha'
import { wishItem } from '../lib/wishItems'
import { HARD_PITY, type BannerStats, type FiveStar, type Outcome } from '../lib/wishStats'

const OUTCOME: Record<Outcome, { char: string; weapon: string; tone: string }> = {
  won: { char: '50/50 gagné', weapon: 'Vedette', tone: 'good' },
  radiance: { char: 'Brillance', weapon: 'Vedette', tone: 'radiance' },
  lost: { char: '50/50 perdu', weapon: 'Hors vedette', tone: 'bad' },
  sure: { char: 'Garanti', weapon: 'Garantie', tone: 'muted' },
  featured: { char: 'Vedette', weapon: 'Vedette', tone: 'muted' }
}
/** Where the 5★ rate starts to climb. */
const SOFT_PITY: Partial<Record<WishBanner, number>> = { '301': 74, '302': 63, '200': 74, '500': 74 }
const CARDS = 12

const elementVar = (element: string | null): CSSProperties =>
  ({ '--el': (element && GAME_ELEMENT_COLOR[element]) || 'var(--accent)' }) as CSSProperties

/** What the next 5★ is, in one line and a few words. */
function nextFive(kind: WishBanner, s: BannerStats): { tone: string; title: string; text: string; odds: string | null } | null {
  if (kind !== '301' && kind !== '302') return null
  const weapon = kind === '302'
  if (s.guaranteed === null)
    return {
      tone: 'muted',
      title: 'Garantie inconnue',
      text: 'Ton historique ne contient pas encore assez de 5★ pour savoir si le prochain est garanti.',
      odds: null
    }
  if (s.guaranteed)
    return {
      tone: 'sure',
      title: 'Garanti',
      text: weapon
        ? 'Ta prochaine arme 5★ sera une des deux armes vedettes.'
        : `Ton prochain 5★ sera le perso vedette.${s.streak >= RADIANCE_STREAK ? ' Et au 50/50 suivant, la Capture de brillance est assurée.' : ''}`,
      odds: '100 %'
    }
  if (weapon) return { tone: 'even', title: 'Pas garanti', text: 'Chance que ta prochaine arme 5★ soit une des deux vedettes.', odds: '75 %' }
  if (s.streak >= RADIANCE_STREAK)
    return {
      tone: 'radiance',
      title: 'Capture de brillance assurée',
      text: 'Tu as perdu trois 50/50 d’affilée : ton prochain 5★ sera le perso vedette.',
      odds: '100 %'
    }
  return {
    tone: 'even',
    title: '50/50',
    text: 'Chance que ton prochain 5★ soit le perso vedette, Capture de brillance comprise.',
    odds: `≈ ${percent(CHARACTER_WIN)}`
  }
}

/** « Capture de brillance »: 50/50 lost in a row, out of the three that make it certain. */
function Radiance({ stats }: { stats: BannerStats }) {
  const n = Math.min(stats.streak, RADIANCE_STREAK)
  const left = RADIANCE_STREAK - n
  const sure = left === 0
  return (
    <div className={`wish-radiance${sure ? ' is-sure' : ''}`}>
      <span className="wish-radiance__name">Capture de brillance</span>
      <span className="wish-radiance__dots" role="img" aria-label={`${n} 50/50 perdus d'affilée sur ${RADIANCE_STREAK}`}>
        {Array.from({ length: RADIANCE_STREAK }, (_, i) => (
          <i key={i} className={i < n ? 'is-on' : ''} />
        ))}
      </span>
      <small>
        {sure
          ? 'Assurée à ton prochain 50/50.'
          : `50/50 perdus d’affilée : ${n}${stats.streakKnown ? '' : ' ou plus'}. Assurée après ${left} perte${left > 1 ? 's' : ''} de plus.`}
        {!sure && ' Elle peut aussi tomber avant.'}
      </small>
    </div>
  )
}

/** Pity, guarantee and « Capture de brillance » on a banner, over the featured character of the moment. */
export function WishSituation({ kind, stats, idx }: { kind: WishBanner; stats: BannerStats; idx: NameIndex | null }) {
  const [picked, setPicked] = useState<string | null>(null)
  const live = stats.live.map((key) => ({ key, ...wishItem(key, idx) })).filter((x) => x.icon)
  const shown = live.find((x) => x.key === picked) ?? live[0] ?? null
  const hard = HARD_PITY[kind]
  const soft = SOFT_PITY[kind]
  const next = nextFive(kind, stats)
  const left = Math.max(1, hard - stats.pity5)
  return (
    <section className="wish-hero" style={elementVar(shown?.element ?? null)} aria-label="Ta situation">
      {/* The only large picture of the panel. */}
      {shown?.icon && kind === '301' && (
        <img key={shown.key} className="wish-hero__art" src={splashUrl(shown.icon)} alt="" decoding="async" draggable={false} />
      )}
      {live.length > 0 && (
        <div className="wish-hero__live">
          <span className="eyebrow">En ce moment</span>
          <div>
            {live.map((x) => (
              <button
                key={x.key}
                className={x === shown ? 'is-on' : ''}
                style={elementVar(x.element)}
                onClick={() => setPicked(x.key)}
                title={x.name}
                aria-label={x.name}
                aria-pressed={x === shown}
              >
                <img src={iconUrl(x.icon!)} alt="" decoding="async" />
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="wish-hero__pity">
        <strong>{stats.pity5}</strong>
        <span>/ {hard}</span>
        <em>pity 5★</em>
        <em className="wish-hero__four">pity 4★ {stats.pity4} / 10</em>
      </div>
      <div className="wish-meter">
        <span style={{ width: `${Math.min(100, (stats.pity5 / hard) * 100)}%` }} />
        {soft && <i style={{ left: `${((soft - 1) / hard) * 100}%` }} title={`Les chances montent dès le ${soft}e vœu`} />}
      </div>
      <p className="wish-hero__note">
        5★ dans {left} vœu{left > 1 ? 'x' : ''} au plus
        {soft && (stats.pity5 + 1 >= soft ? ' · chances en hausse' : ` · chances en hausse dans ${soft - 1 - stats.pity5}`)}
        
      </p>
      {next && (
        <div className={`wish-next is-${next.tone}`}>
          <div>
            <b>{next.title}</b>
            <small>{next.text}</small>
          </div>
          {next.odds && <strong>{next.odds}</strong>}
        </div>
      )}
      {kind === '301' && stats.guaranteed !== null && next?.tone !== 'radiance' && <Radiance stats={stats} />}
    </section>
  )
}

/** Every 5★ obtained, latest first: small portraits only, the rest on demand. */
export function FiveStarCards({ kind, fives, idx }: { kind: WishBanner; fives: FiveStar[]; idx: NameIndex | null }) {
  const [all, setAll] = useState(false)
  const hard = HARD_PITY[kind]
  return (
    <section className="build-block">
      <header className="build-block__head">
        <span className="eyebrow">Tes 5★</span>
        <span className="build-block__hint">pity à l’obtention</span>
      </header>
      <ul className="wish-cards">
        {(all ? fives : fives.slice(0, CARDS)).map((f) => {
          const item = wishItem(f.wish.name, idx)
          const tone = f.pity >= hard * 0.82 ? 'bad' : f.pity <= hard * 0.55 ? 'good' : 'ok'
          const outcome = f.outcome && OUTCOME[f.outcome]
          return (
            <li key={f.wish.id} className={`wish-card${item.element ? '' : ' is-weapon'}`} style={elementVar(item.element)}>
              {item.icon && <img src={iconUrl(item.icon)} alt="" loading="lazy" decoding="async" draggable={false} />}
              <span
                className={`wish-card__pity is-${tone}`}
                title={f.atLeast ? 'Premier 5★ connu : des vœux plus anciens peuvent manquer' : `Obtenu au ${f.pity}e vœu`}
              >
                {f.atLeast && '≥ '}
                {f.pity}
              </span>
              <span className="wish-card__text">
                <b title={item.name}>{item.name}</b>
                {outcome && <small className={`is-${outcome.tone}`}>{outcome[kind === '302' ? 'weapon' : 'char']}</small>}
                <small>{new Date(`${f.wish.time.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR')}</small>
              </span>
            </li>
          )
        })}
      </ul>
      {fives.length > CARDS && (
        <button className="link-btn" onClick={() => setAll((v) => !v)}>
          {all ? 'Voir moins' : `Voir les ${fives.length} 5★`}
        </button>
      )}
    </section>
  )
}
