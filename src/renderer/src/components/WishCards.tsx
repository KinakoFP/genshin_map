import { useMemo, useState, type CSSProperties } from 'react'
import type { WishBanner } from '../../../shared/wishTypes'
import { GAME_ELEMENT_COLOR, iconUrl, splashUrl, type NameIndex } from '../lib/builds'
import { CHARACTER_WINS, percent, RADIANCE_RATES, RADIANCE_STREAK } from '../lib/gacha'
import { bannerLuck } from '../lib/luck'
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
/** « 52,5 % ». */
const exact = (p: number): string => `${(p * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`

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
    odds: `${s.streakKnown ? '' : '≥ '}${exact(CHARACTER_WINS[s.streak])}`
  }
}

/** « Capture de brillance »: its chance at each number of 50/50 lost in a row, and where the player stands. */
function Radiance({ stats }: { stats: BannerStats }) {
  const n = Math.min(stats.streak, RADIANCE_STREAK)
  const rate = RADIANCE_RATES[n]
  return (
    <div className={`wish-radiance${n === RADIANCE_STREAK ? ' is-sure' : ''}`}>
      <span className="wish-radiance__name">Capture de brillance</span>
      <strong>
        {!stats.streakKnown && rate < 1 && '≥ '}
        {exact(rate)}
      </strong>
      <ol aria-label="Chance de la Capture de brillance selon les 50/50 perdus d’affilée">
        {RADIANCE_RATES.map((r, i) => (
          <li key={i} className={i === n ? 'is-now' : i < n ? 'is-past' : ''} aria-current={i === n ? 'step' : undefined}>
            <b>{exact(r)}</b>
            <small>{i === 0 ? 'aucune perte' : `${i} perte${i > 1 ? 's' : ''}`}</small>
          </li>
        ))}
      </ol>
      <small>
        {rate === 1
          ? 'Trois 50/50 perdus d’affilée : le prochain est gagné à coup sûr.'
          : `Chance qu’elle sauve ton prochain 50/50 s’il est perdu. En tout, ${exact(CHARACTER_WINS[n])} de chances d’avoir le perso vedette.`}
        {!stats.streakKnown && rate < 1 && ' Peut-être plus : ton historique commence en cours de route.'}
        {rate < 1 && ' 5 % et 50 % : estimation des joueurs, non publiée par HoYoverse.'}
      </small>
    </div>
  )
}

const one = (v: number): string => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
/** Below this many 5★, one more can change everything. */
const FEW = 8

function verdict(luckier: number): { tone: string; title: string } {
  if (luckier >= 0.6) return { tone: 'good', title: 'Plus de chance que la moyenne' }
  if (luckier <= 0.4) return { tone: 'bad', title: 'Moins de chance que la moyenne' }
  return { tone: 'ok', title: 'Dans la moyenne' }
}

function LuckRow({ name, detail, value }: { name: string; detail: string; value: number }) {
  return (
    <li>
      <span>
        {name}
        <small>{detail}</small>
      </span>
      <b className={`is-${verdict(value).tone}`}>{percent(value)}</b>
    </li>
  )
}

/** « Ta chance »: the account against the average player, from the game's odds. */
export function WishLuck({ kind, stats }: { kind: WishBanner; stats: BannerStats }) {
  const luck = useMemo(() => bannerLuck(kind, stats), [kind, stats])
  if (!luck) return null
  const { tone, title } = verdict(luck.overall)
  const saved = Math.round(luck.saved)
  const weapon = kind === '302'
  return (
    <section className="build-block wish-luck">
      <header className="build-block__head">
        <span className="eyebrow">Ta chance</span>
        <span className="build-block__hint">sur {luck.fives} 5★</span>
      </header>
      <div className="wish-luck__head">
        <div>
          <b>{title}</b>
          <small>Tu as eu plus de chance que {percent(luck.overall).replace('<', 'moins de').replace('>', 'plus de')} des joueurs.</small>
        </div>
        <strong className={`is-${tone}`}>{percent(luck.overall)}</strong>
      </div>
      <div className="wish-luck__scale" aria-hidden="true">
        <i style={{ left: `${luck.overall * 100}%` }} />
      </div>
      <div className="wish-luck__ends" aria-hidden="true">
        <span>Malchance</span>
        <span>Moyenne</span>
        <span>Chance</span>
      </div>
      {luck.featured && (
        <ul>
          <LuckRow
            name="Vitesse des 5★"
            detail={`un tous les ${one(luck.pity.mean)} vœux, ${one(luck.pity.expected)} en moyenne`}
            value={luck.pity.luckier}
          />
          <LuckRow
            name={weapon ? 'Armes vedettes' : '50/50'}
            detail={`${luck.featured.won} sur ${luck.featured.total}, ${one(luck.featured.expected)} en moyenne`}
            value={luck.featured.luckier}
          />
        </ul>
      )}
      <p className="build-note">
        {saved === 0
          ? 'Tu as dépensé autant de vœux qu’un joueur moyen.'
          : `Environ ${Math.abs(saved).toLocaleString('fr-FR')} vœu${Math.abs(saved) > 1 ? 'x' : ''} ${saved > 0 ? 'économisés' : 'de plus'} par rapport à un joueur moyen.`}{' '}
        Comparé aux taux du jeu, calculé sur ce PC.
        {luck.fives < FEW && ' Avec si peu de 5★, ça peut encore beaucoup bouger.'}
      </p>
    </section>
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
      {kind === '301' && stats.guaranteed !== null && <Radiance stats={stats} />}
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
              <span className="wish-card__stars" aria-hidden="true">
                ★★★★★
              </span>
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
