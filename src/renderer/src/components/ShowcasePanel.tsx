import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { Showcase, ShowcaseAvatar } from '../../../shared/buildTypes'
import { usePersistentState } from '../hooks/usePersistentState'
import { useBuildNames } from '../data/buildNamesStore'
import { talentGuideByName, useTalentGuidesVersion } from '../data/talentPriorityStore'
import {
  ELEMENT_DMG,
  SLOT_LABEL,
  SLOT_OF,
  STAT_LABEL,
  artifactsToReplace,
  critGrade,
  critValue,
  setCritBonus,
  formatStat,
  iconUrl,
  mainStatsOf,
  GAME_ELEMENT_COLOR,
  splashUrl,
  statKeys,
  statOf,
  type NameIndex,
  type StatKey
} from '../lib/builds'
import { pickBuild } from '../lib/talentPriority'
import { PanelHead } from './PanelFrame'
import { BuildGuide } from './BuildGuide'
import { buildScore } from '../lib/buildScore'
import { WeaponSimulator } from './WeaponSimulator'
import { TeamsGuide } from './TeamsGuide'
import { ConstellationsPanel } from './ConstellationsPanel'
import { pictureUrl } from './ProfileBanner'
import { ElementIcon } from './ElementIcon'
import { InvestmentPanel } from './InvestmentPanel'


function avatarInfo(idx: NameIndex | null, id: number) {
  const a = idx?.names.avatars[String(id)]
  if (a) return a
  // Travelers (10000005 / 10000007) show under one id per element.
  return { name: id === 10000007 ? 'Voyageuse' : 'Voyageur', en: '', icon: '', element: '', rank: 5, weaponType: '' }
}

/**
 * « Ma vitrine »: the characters a player shows in their in-game profile
 * (Enka.Network, from the UID), each checked against the community build.
 */
export function ShowcasePanel({ onClose, sidebarHidden = false }: { onClose: () => void; sidebarHidden?: boolean }) {
  const [uid, setUid] = usePersistentState<string>('showcaseUid', '')
  const [draft, setDraft] = useState(uid)
  const [data, setData] = useState<Showcase | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState('')
  // Remembered: Alt+B reopens the character looked at last.
  const [openId, setOpenId] = usePersistentState<number | null>('showcaseLast', null)
  const idx = useBuildNames()
  useTalentGuidesVersion()

  const load = useCallback((id: string, force: boolean) => {
    setStatus('loading')
    window.api
      .getShowcase(id, force)
      .then((d) => {
        setData(d)
        setStatus('idle')
      })
      .catch((e) => {
        setError(String(e?.message ?? e))
        setStatus('error')
      })
  }, [])
  useEffect(() => {
    if (uid) load(uid, false)
  }, [uid, load])

  const submit = (): void => {
    const id = draft.trim()
    if (!/^\d{9,10}$/.test(id)) {
      setError('Un UID fait 9 ou 10 chiffres (en bas à droite de ton écran en jeu).')
      setStatus('error')
      return
    }
    setOpenId(null)
    if (id === uid) load(id, true)
    else setUid(id)
  }

  const open = data?.avatars.find((a) => a.id === openId) ?? null
  // A character's page takes on their element's colour (accent, bars, ornaments).
  const openColor = open ? GAME_ELEMENT_COLOR[avatarInfo(idx, open.id).element] : undefined

  return (
    <section
      className={`showcase${sidebarHidden ? ' showcase--alone' : ''}${openColor ? ' el-tint' : ''}`}
      style={openColor ? ({ '--el-tint': openColor } as CSSProperties) : undefined}
      aria-label="Ma vitrine"
    >
      <PanelHead panel="showcase" onClose={onClose} closeLabel="Fermer la vitrine">
        {open ? (
          <button className="link-btn" data-pad-back onClick={() => setOpenId(null)}>
            ‹ Ma vitrine
          </button>
        ) : (
          <span className="showcase__title">Ma vitrine</span>
        )}
      </PanelHead>

      <div className="showcase__scroll">
        {open && data ? (
          <>
            {data.avatars.length > 1 && (
              <div className="showcase-switch" role="group" aria-label="Changer de perso">
                {data.avatars.map((a) => {
                  const info = avatarInfo(idx, a.id)
                  return (
                    <button
                      key={a.id}
                      className={`showcase-switch__btn${a.id === open.id ? ' is-on' : ''}`}
                      onClick={() => setOpenId(a.id)}
                      title={info.name}
                      aria-label={info.name}
                      aria-pressed={a.id === open.id}
                    >
                      {info.icon && <img src={iconUrl(a.costume?.icon ?? info.icon)} alt="" />}
                    </button>
                  )
                })}
              </div>
            )}
            <AvatarDetail key={open.id} avatar={open} idx={idx} />
          </>
        ) : (
          <>
            <form
              className="showcase-uid"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <label className="line-field">
                <span className="showcase-uid__label">UID</span>
                <input
                  inputMode="numeric"
                  placeholder="Ton UID Genshin"
                  aria-label="UID Genshin"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
                />
              </label>
              <button className="outline-btn" type="submit" disabled={status === 'loading'}>
                {data && draft === uid ? 'Actualiser' : 'Charger'}
              </button>
            </form>
            {status === 'error' && <p className="showcase__error">{error}</p>}
            {status === 'loading' && <p className="empty-note">Chargement de la vitrine…</p>}
            {!uid && status !== 'loading' && (
              <p className="showcase__help">
                Entre ton UID pour voir les persos de ta vitrine en jeu, avec leurs stats, et ce qu'il faut changer
                d'après le build conseillé. Seul ton UID est envoyé à Enka.Network, qui lit ta vitrine publique.
              </p>
            )}
            {data && <PlayerCard data={data} idx={idx} />}
            {data && data.avatars.length === 0 && (
              <p className="showcase__help">
                Aucun détail de perso visible. En jeu : Profil → Vitrine de personnages, ajoute des persos et active «
                Afficher les détails du personnage », puis réessaie dans quelques minutes.
              </p>
            )}
            {data && data.avatars.length > 0 && (
              <ul className="showcase-grid">
                {data.avatars.map((a) => {
                  const info = avatarInfo(idx, a.id)
                  return (
                    <li key={a.id}>
                      <button
                        className={`showcase-card rank-${info.rank}`}
                        style={{ '--el': GAME_ELEMENT_COLOR[info.element] ?? 'var(--accent)' } as CSSProperties}
                        onClick={() => setOpenId(a.id)}
                      >
                        {info.icon ? (
                          <img className="showcase-card__img" src={iconUrl(a.costume?.icon ?? info.icon)} alt="" />
                        ) : (
                          <span className="showcase-card__img" />
                        )}
                        <span className="showcase-card__name">{info.name}</span>
                        <span className="showcase-card__meta">
                          Nv. {a.level ?? '?'} · C{a.constellation}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            {data && (
              <p className="build-source">
                Vitrine lue le {new Date(data.fetchedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}{' '}
                via Enka.Network. Un changement en jeu apparaît quelques minutes plus tard.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function PlayerCard({ data, idx }: { data: Showcase; idx: NameIndex | null }) {
  const p = data.player
  const pic = p.avatarId ? avatarInfo(idx, p.avatarId) : null
  const src = p.picture ? pictureUrl(p.picture) : pic?.icon ? iconUrl(pic.icon) : null
  return (
    <div className="showcase-player">
      {src ? <img className="showcase-player__pic" src={src} alt="" /> : null}
      <div className="showcase-player__text">
        <span className="showcase-player__name">{p.nickname}</span>
        <span className="showcase-player__meta">
          Rang {p.level}
          {p.worldLevel !== null && ` · Monde ${p.worldLevel}`}
          {p.achievements !== null && ` · ${p.achievements} succès`}
          {p.abyss && ` · Abîme ${p.abyss}`}
        </span>
        {p.signature && <span className="showcase-player__sig">« {p.signature} »</span>}
      </div>
    </div>
  )
}

/** Final stats shown, in the order of the in-game character screen. */
function statRows(a: ShowcaseAvatar, element: string): { key: StatKey; label: string; value: number; pct: boolean }[] {
  const p = (id: string): number => a.props[id] ?? 0
  const rows: { key: StatKey; label: string; value: number; pct: boolean }[] = [
    { key: 'HP_PERCENT', label: 'PV max', value: p('2000'), pct: false },
    { key: 'ATTACK_PERCENT', label: 'ATQ', value: p('2001'), pct: false },
    { key: 'DEFENSE_PERCENT', label: 'DÉF', value: p('2002'), pct: false },
    { key: 'ELEMENT_MASTERY', label: 'Maîtrise élémentaire', value: p('28'), pct: false },
    { key: 'CRITICAL', label: 'Taux CRIT', value: p('20') * 100, pct: true },
    { key: 'CRITICAL_HURT', label: 'DGT CRIT', value: p('22') * 100, pct: true },
    { key: 'CHARGE_EFFICIENCY', label: "Recharge d'énergie", value: p('23') * 100, pct: true }
  ]
  const dmg = ELEMENT_DMG[element]
  const dmgId: Partial<Record<StatKey, string>> = {
    FIRE_ADD_HURT: '40',
    ELEC_ADD_HURT: '41',
    WATER_ADD_HURT: '42',
    GRASS_ADD_HURT: '43',
    WIND_ADD_HURT: '44',
    ROCK_ADD_HURT: '45',
    ICE_ADD_HURT: '46'
  }
  if (dmg && dmgId[dmg]) rows.push({ key: dmg, label: STAT_LABEL[dmg], value: p(dmgId[dmg]!) * 100, pct: true })
  if (p('30') > 0) rows.push({ key: 'PHYSICAL_ADD_HURT', label: STAT_LABEL.PHYSICAL_ADD_HURT, value: p('30') * 100, pct: true })
  if (p('26') > 0) rows.push({ key: 'HEAL_ADD', label: STAT_LABEL.HEAL_ADD, value: p('26') * 100, pct: true })
  return rows
}

function AvatarDetail({ avatar, idx }: { avatar: ShowcaseAvatar; idx: NameIndex | null }) {
  const info = avatarInfo(idx, avatar.id)
  const guide = info.en ? talentGuideByName(info.en) : null
  const [buildIndex, setBuildIndex] = useState<number | undefined>(undefined)
  const build = guide ? pickBuild(guide, buildIndex) : null
  const color = GAME_ELEMENT_COLOR[info.element] ?? 'var(--accent)'

  // Stats the build cares about: main stats of sands/goblet/circlet and the substats.
  const wanted = useMemo(() => {
    const s = new Set<StatKey>()
    if (!build) return s
    for (const m of mainStatsOf(build, info.element)) m.keys.forEach((k) => s.add(k))
    for (const l of build.substats) statKeys(l.text, info.element).forEach((k) => s.add(k))
    if (s.has('HP')) s.add('HP_PERCENT')
    if (s.has('ATTACK')) s.add('ATTACK_PERCENT')
    if (s.has('DEFENSE')) s.add('DEFENSE_PERCENT')
    return s
  }, [build, info.element])

  const rows = statRows(avatar, info.element)
  const cr = (avatar.props['20'] ?? 0) * 100
  const cd = (avatar.props['22'] ?? 0) * 100
  const cv = critValue(avatar.artifacts)
  const grade = critGrade(cv)
  const critWanted = wanted.has('CRITICAL') || wanted.has('CRITICAL_HURT')
  // A 4-piece set's crit rate only shows in combat (e.g. Obsidian Codex +40 %).
  const setCrit = setCritBonus(avatar.artifacts, idx?.names ?? null)
  // The piece to change first, against the build (wrong main stat, then fewest useful rolls).
  const scores = build && avatar.artifacts.length > 0 ? artifactsToReplace(avatar.artifacts, build, info.element) : []
  const worst = scores[0] && (scores[0].wrongMain || scores[0].rolls < (scores[scores.length - 1]?.rolls ?? 0) * 0.75 || (scores[0].artifact.level ?? 0) < 16) ? scores[0] : null
  const crFight = Math.min(100, cr + (setCrit?.value ?? 0))
  const ratio = crFight > 0 ? cd / crFight : 0
  const score = build ? buildScore(avatar, build, info.element, idx) : null
  const weapon = avatar.weapon
  const weaponInfo = weapon ? idx?.names.weapons[String(weapon.id)] : undefined

  const advice: string[] = []
  if (critWanted && cr > 0) {
    if (crFight < 50) advice.push(`Taux CRIT bas (${formatStat('CRITICAL', crFight)}) : vise au moins 60 %.`)
    else if (ratio > 2.6) advice.push('Ratio CRIT déséquilibré : monte le taux CRIT (idéal : environ 1 pour 2).')
    else if (ratio < 1.5 && crFight >= 60) advice.push('Beaucoup de taux CRIT : privilégie les DGT CRIT (idéal : environ 1 pour 2).')
  }
  const erRank = build?.substats.findIndex((l) => statKeys(l.text).includes('CHARGE_EFFICIENCY')) ?? -1
  if (erRank === 0 && (avatar.props['23'] ?? 0) * 100 < 140)
    advice.push("La recharge d'énergie est la priorité de ce build : vise environ 140-180 % selon ton équipe.")

  return (
    <div className="showcase-detail" style={{ '--el': color } as CSSProperties}>
      <div className="showcase-hero">
        {(avatar.costume?.art || info.icon) && (
          <img
            className="showcase-hero__splash"
            src={avatar.costume?.art ? iconUrl(avatar.costume.art) : splashUrl(info.icon!)}
            alt=""
          />
        )}
        {avatar.costume?.art && <span className="showcase-hero__skin">Tenue</span>}
        <div className="showcase-hero__text">
          <span className="showcase-hero__name">
            <ElementIcon element={info.element} size={18} />
            {info.name}
          </span>
          <span className="showcase-hero__meta">
            Nv. {avatar.level ?? '?'} · Constellation {avatar.constellation}
            {avatar.friendship ? ` · Amitié ${avatar.friendship}` : ''}
          </span>
        </div>
        {score && (
          <span className={`showcase-score is-${score.grade.tone}`} title="Note du build par rapport au build conseillé">
            <strong>{score.total}</strong>
            <span>/100</span>
          </span>
        )}
      </div>

      {score && (
        <section className="build-block showcase-scorebox">
          <header className="build-block__head">
            <span className="eyebrow">Note du build</span>
            <span className="build-block__hint">
              {score.total}/100 · {score.grade.label}
            </span>
          </header>
          <ul className="score-parts">
            {score.parts.map((p) => (
              <li key={p.key} title={p.todo ?? 'Rien à gagner ici'}>
                <span className="score-parts__label">{p.label}</span>
                <span className="score-parts__bar">
                  <span style={{ width: `${(p.points / p.max) * 100}%` }} />
                </span>
                <span className="score-parts__pts">
                  {Math.round(p.points)}/{p.max}
                </span>
              </li>
            ))}
          </ul>
          {score.gains.length > 0 ? (
            <>
              <span className="eyebrow">Ce qui fait le plus gagner</span>
              <ol className="score-gains">
                {score.gains.slice(0, 4).map((g) => (
                  <li key={g.text}>
                    <span>{g.text}</span>
                    <span className="score-gains__pts">+{g.points}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="build-note">Rien à reprendre : le build est complet.</p>
          )}
        </section>
      )}

      {build && (
        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Meilleur investissement</span>
            <span className="build-block__hint">gain de dégâts estimé</span>
          </header>
          <InvestmentPanel
            avatar={avatar}
            build={build}
            element={info.element}
            weaponType={info.weaponType}
            rarity={info.rank}
            idx={idx}
          />
        </section>
      )}

      <div className="showcase-gear">
        {weapon && (
          <div className="showcase-weapon">
            <img className={`build-icon rank-${weapon.rank}`} src={iconUrl(weapon.icon)} alt="" />
            <span className="showcase-weapon__text">
              <span className="build-item__name">{weaponInfo?.name ?? 'Arme'}</span>
              <span className="build-item__note">
                Nv. {weapon.level} · R{weapon.refine}
              </span>
            </span>
          </div>
        )}
        <div className="showcase-arts">
          {avatar.artifacts.map((a) => {
            const slot = SLOT_OF[a.slot]
            const main = statOf(a.main.prop)
            return (
              <span
                key={a.slot}
                className={`showcase-art${worst?.artifact === a ? ' is-worst' : ''}`}
                title={`${slot ? SLOT_LABEL[slot] : ''} · ${idx?.names.sets[String(a.setId)]?.name ?? ''} · +${a.level ?? 0}`}
              >
                <img className={`build-icon rank-${a.rank}`} src={iconUrl(a.icon)} alt="" />
                <span className="showcase-art__main">{STAT_LABEL[main] ?? main}</span>
              </span>
            )
          })}
        </div>
        {worst && (
          <p className="showcase-worst">
            <span className="showcase-worst__tag">À remplacer en priorité</span>
            <strong>{SLOT_LABEL[worst.slot]}</strong>
            {idx?.names.sets[String(worst.artifact.setId)] ? ` (${idx.names.sets[String(worst.artifact.setId)].name})` : ''} :{' '}
            {worst.reason}.
            {scores.length > 1 && (
              <span className="showcase-worst__rest">
                Jets utiles par pièce :{' '}
                {scores
                  .slice()
                  .sort((x, y) => avatar.artifacts.indexOf(x.artifact) - avatar.artifacts.indexOf(y.artifact))
                  .map((s) => `${SLOT_LABEL[s.slot]} ${s.rolls.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}`)
                  .join(' · ')}
              </span>
            )}
          </p>
        )}
      </div>

      <section className="build-block">
        <header className="build-block__head">
          <span className="eyebrow">Stats de ton perso</span>
          {build && <span className="build-block__hint">★ = stat conseillée par le build</span>}
        </header>
        <ul className="showcase-stats">
          {rows.map((r) => (
            <li key={r.label} className={`showcase-stat${wanted.has(r.key) ? ' is-wanted' : ''}`}>
              <span className="showcase-stat__label">
                {wanted.has(r.key) && <span className="showcase-stat__star">★</span>}
                {r.label}
              </span>
              <span className="showcase-stat__value">
                {r.pct
                  ? `${r.value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
                  : Math.round(r.value).toLocaleString('fr-FR')}
              </span>
            </li>
          ))}
        </ul>
        {critWanted && avatar.artifacts.length > 0 && (
          <p className={`showcase-cv is-${grade.tone}`}>
            Valeur CRIT des artéfacts : <strong>{Math.round(cv)}</strong> ({grade.label})
            {cr > 0 && ` · ratio 1 pour ${ratio.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}`}
            {setCrit && (
              <span className="showcase-cv__set">
                Avec {setCrit.set} : +{formatStat('CRITICAL', setCrit.value)} de taux CRIT en combat, soit{' '}
                {formatStat('CRITICAL', crFight)} (compté dans le ratio).
              </span>
            )}
          </p>
        )}
        {advice.length > 0 && (
          <ul className="showcase-advice">
            {advice.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="build-block">
        <header className="build-block__head">
          <span className="eyebrow">Meilleures équipes</span>
          <span className="build-block__hint">clique pour le build et la rotation</span>
        </header>
        <TeamsGuide nameEn={idx?.names.avatars[String(avatar.id)]?.en} limit={3} />
      </section>

      <WeaponSimulator avatar={avatar} element={info.element} weaponType={info.weaponType} build={build} idx={idx} />

      <section className="build-block">
        <header className="build-block__head">
          <span className="eyebrow">Constellations</span>
          <span className="build-block__hint">gain de dégâts estimé de chacune</span>
        </header>
        <ConstellationsPanel avatar={avatar} build={build} element={info.element} />
      </section>

      {guide ? (
        <>
          <div className="showcase-sep">
            <span className="eyebrow">Ton build comparé au build conseillé</span>
          </div>
          <BuildGuide guide={guide} element={info.element} buildIndex={buildIndex} onBuildChange={setBuildIndex} mine={avatar} />
        </>
      ) : (
        <p className="empty-note">Pas de build conseillé pour ce perso dans la feuille de la communauté.</p>
      )}
    </div>
  )
}
