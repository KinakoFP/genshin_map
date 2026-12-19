import { useEffect, useMemo, useState } from 'react'
import type { ConstellationData, ShowcaseAvatar } from '../../../shared/buildTypes'
import { iconUrl } from '../lib/builds'
import { formatGain, isSupport, talentShare } from '../lib/damage'
import { constellationGains, loadConstellations, type ConstellationGain } from '../lib/constellations'
import type { ConsEffect } from '../lib/constellationEffects'
import { TALENT_LABEL, type TalentBuild } from '../lib/talentPriority'

const KEY_LABEL: Record<ConsEffect['key'], string> = {
  ATTACK_PERCENT: 'ATQ',
  HP_PERCENT: 'PV max',
  DEFENSE_PERCENT: 'DÉF',
  ELEMENT_MASTERY: 'Maîtrise élémentaire',
  CRITICAL: 'Taux CRIT',
  CRITICAL_HURT: 'DGT CRIT',
  DMG: 'DGT',
  RES_SHRED: 'RÉS ennemie',
  DEF_IGNORE: 'DÉF ennemie',
  BASE_ATTACK: 'ATQ de base',
  ELEVATION: 'Élévation des DGT de réaction sélène',
  FLAT: 'DGT de chaque coup'
}
const STAT_NAME = { ATK: 'de l’ATQ', HP: 'des PV max', DEF: 'de la DÉF', EM: 'de la maîtrise' }

const effectText = (e: ConsEffect): string => {
  const flat = e.key === 'ELEMENT_MASTERY' || e.key === 'BASE_ATTACK'
  const v = flat
    ? `${Math.round(e.value)}`
    : `${(e.value * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
  const sign = e.key === 'RES_SHRED' || e.key === 'DEF_IGNORE' ? '−' : '+'
  const notes = [
    Array.isArray(e.on) ? e.on.map((k) => TALENT_LABEL[k].toLowerCase()).join(' et ') : e.on === 'lunar' ? 'réactions sélènes' : '',
    e.uptime < 0.99 ? `actif ${Math.round(e.uptime * 100)} % du temps` : ''
  ].filter(Boolean)
  return `${KEY_LABEL[e.key]} ${sign}${v}${e.stat ? ` ${STAT_NAME[e.stat]}` : ''}${notes.length ? ` (${notes.join(', ')})` : ''}`
}

/** « +12 % », « au moins +7 % », or what kind of effect it is when it can't be counted. */
function GainTag({ gain, suffix = '', title }: { gain: ConstellationGain | undefined; suffix?: string; title?: string }) {
  if (gain?.total && gain.total >= 0.005)
    return (
      <span className="cons-gain is-up" title={title}>
        {gain.more && <span className="cons-gain__least">au moins </span>}
        {formatGain(gain.total)}
        {suffix}
      </span>
    )
  if (gain?.more)
    return (
      <span className="cons-gain is-more" title="Ajoute des dégâts, mais le texte ne permet pas de les chiffrer">
        dégâts en plus
      </span>
    )
  return <span className="cons-gain">{gain?.team ? 'équipe' : 'utilitaire'}</span>
}

/** Six points for a character's figure, the same every time (seeded by their id). */
function starPoints(id: number): [number, number][] {
  let seed = id % 2147483647 || 1
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  return Array.from({ length: 6 }, (_, i) => [24 + i * 46 + (rand() - 0.5) * 18, 16 + rand() * 58])
}

/** The constellation as a figure: six stars joined in order, lit up to the ones owned. */
function StarChart({ id, owned, open, onPick }: { id: number; owned: number; open: number | null; onPick: (i: number) => void }) {
  const pts = starPoints(id)
  return (
    <svg className="cons-chart" viewBox="0 0 280 90" role="group" aria-label={`Constellation : ${owned} sur 6`}>
      {pts.slice(1).map(([x, y], i) => (
        <line
          key={i}
          x1={pts[i][0]}
          y1={pts[i][1]}
          x2={x}
          y2={y}
          className={i + 1 < owned ? 'is-lit' : undefined}
        />
      ))}
      {pts.map(([x, y], i) => (
        <g
          key={i}
          className={`cons-chart__star${i < owned ? ' is-lit' : ''}${open === i ? ' is-open' : ''}`}
          transform={`translate(${x} ${y})`}
          onClick={() => onPick(i)}
        >
          <title>C{i + 1}</title>
          <circle r="11" className="cons-chart__hit" />
          {i < owned && <circle r="7" className="cons-chart__halo" />}
          <path d="M0 -6 1.4 -1.4 6 0 1.4 1.4 0 6 -1.4 1.4 -6 0 -1.4 -1.4z" />
        </g>
      ))}
    </svg>
  )
}

/**
 * « Constellations »: the six, the ones the character has, what each does and
 * an estimate of what it adds to their damage (lib/damage.ts): talent levels
 * for C3/C5, damage-related effects for the others, « utilitaire » otherwise.
 */
export function ConstellationsPanel({
  avatar,
  build,
  element
}: {
  avatar: ShowcaseAvatar
  build: TalentBuild | null
  element: string
}) {
  const [state, setState] = useState<{ data?: ConstellationData; error?: string }>({})
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => {
    setState({})
    setOpen(null)
    let live = true
    loadConstellations(avatar.id).then(
      (data) => live && setState({ data }),
      (e) => live && setState({ error: String(e) })
    )
    return () => {
      live = false
    }
  }, [avatar.id])

  const gains = useMemo(
    () => (state.data ? constellationGains(state.data, avatar, build, element) : []),
    [state.data, avatar, build, element]
  )

  if (state.error) return <p className="empty-note">{state.error}</p>
  const data = state.data
  if (!data) return <p className="empty-note">Chargement des constellations…</p>

  const owned = avatar.constellation
  const nextGain = owned < 6 ? gains[owned] : null
  return (
    <div className="cons">
      <StarChart id={avatar.id} owned={owned} open={open} onPick={(i) => setOpen(open === i ? null : i)} />
      <p className="cons__summary">
        <strong>C{owned}</strong>
        {owned < 6 && nextGain ? (
          <>
            {' '}
            · prochaine : C{owned + 1}{' '}
            <GainTag gain={nextGain} suffix=" de dégâts estimés" />
          </>
        ) : (
          ' · toutes débloquées'
        )}
      </p>
      <ol className="cons-list">
        {data.constellations.map((c, i) => {
          const g = gains[i]
          const has = i < owned
          const isOpen = open === i
          return (
            <li key={c.name} className={`cons-item${has ? ' is-owned' : ''}${isOpen ? ' is-open' : ''}`}>
              <button className="cons-item__head" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
                <span className="cons-item__icon">
                  <img src={iconUrl(c.icon)} alt="" loading="lazy" />
                </span>
                <span className="cons-item__title">
                  <span className="cons-item__rank">C{i + 1}</span>
                  <span className="cons-item__name">{c.name}</span>
                </span>
                <GainTag gain={g} title={has ? 'Ce qu’elle t’apporte' : 'Ce qu’elle t’apporterait'} />
              </button>
              {isOpen && (
                <div className="cons-item__body">
                  <p className="cons-item__desc">{c.description}</p>
                  {g?.talent && (
                    <p className="cons-item__calc">
                      {TALENT_LABEL[g.talent.key]} « {g.talent.name} » niv. {g.talent.from} → {g.talent.to} : multiplicateurs{' '}
                      {formatGain(g.talent.growth)}. Pèse environ {Math.round(talentShare(build, g.talent.key) * 100)} % de tes
                      dégâts d’après la priorité des aptitudes, soit {formatGain(g.total ?? 0)} au total.
                    </p>
                  )}
                  {g && g.effects.length > 0 && (
                    <p className="cons-item__calc">Compté : {g.effects.map(effectText).join(' · ')}.</p>
                  )}
                  {g?.more && (
                    <p className="cons-item__calc">
                      {g.total ? 'Non compté en plus' : 'Non chiffré'} : elle ajoute aussi des dégâts qui dépendent de la
                      rotation (attaque ou utilisation supplémentaire, recharge plus courte, cumuls…).
                    </p>
                  )}
                  {g && g.total === null && !g.talent && !g.more && (
                    <p className="cons-item__calc">
                      {g.team
                        ? 'Profite aux autres persos : rien de plus pour ses propres dégâts.'
                        : 'Pas de dégâts en plus en jeu normal : énergie, soins, survie…'}
                    </p>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {isSupport(build) && (
        <p className="build-note">
          Rôle de soutien : les gains comptent ses propres dégâts et les bonus qu’il se donne, pas ce qu’il apporte à
          l’équipe (soins, buffs) qui fait souvent le gros de sa valeur.
        </p>
      )}
      <p className="build-note">
        Estimations sur tes stats de vitrine avec les bonus habituels d’une équipe, chaque constellation s’ajoutant aux
        précédentes. Un bonus limité à une aptitude ne compte que pour sa part des dégâts. C’est un indice pour comparer,
        pas une simulation de rotation.
      </p>
    </div>
  )
}
