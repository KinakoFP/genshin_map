import { useEffect, useMemo, useState } from 'react'
import type { ConstellationData, ShowcaseAvatar } from '../../../shared/buildTypes'
import { iconUrl } from '../lib/builds'
import { EFFECT_LABEL, formatGain, isSupport, talentShare, type Effect } from '../lib/damage'
import { constellationGains, loadConstellations } from '../lib/constellations'
import { STAT_LABEL } from '../lib/builds'
import { TALENT_LABEL, type TalentBuild } from '../lib/talentPriority'

const effectText = (e: Effect): string => {
  const pct = e.key !== 'ELEMENT_MASTERY'
  const v = pct ? `${(e.value * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %` : `${Math.round(e.value)}`
  const label = EFFECT_LABEL[e.key] ?? STAT_LABEL[e.key as keyof typeof STAT_LABEL] ?? e.key
  return `${label} ${e.key === 'RES_SHRED' ? '−' : '+'}${v}${e.partial ? ` (${e.partial})` : ''}`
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
      <p className="cons__summary">
        <strong>C{owned}</strong>
        {owned < 6 && nextGain ? (
          <>
            {' '}
            · prochaine : C{owned + 1}{' '}
            {nextGain.total !== null && nextGain.total >= 0.005 ? (
              <span className="cons-gain is-up">{formatGain(nextGain.total)} de dégâts estimés</span>
            ) : (
              <span className="cons-gain">utilitaire</span>
            )}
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
                {g?.total !== null && g?.total !== undefined && Math.abs(g.total) >= 0.005 ? (
                  <span className="cons-gain is-up" title={has ? 'Ce qu’elle t’apporte' : 'Ce qu’elle t’apporterait'}>
                    {formatGain(g.total)}
                  </span>
                ) : (
                  <span className="cons-gain">utilitaire</span>
                )}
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
                    <p className="cons-item__calc">Compté au maximum : {g.effects.map(effectText).join(' · ')}.</p>
                  )}
                  {g && g.total === null && !g.talent && (
                    <p className="cons-item__calc">
                      Pas de bonus de dégâts chiffrable : effet utilitaire (énergie, soins, bouclier…) ou trop lié à la
                      rotation pour être estimé.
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
        Estimations sur tes stats de vitrine : un indice pour comparer, pas un vrai DPS (rotation et buffs d’équipe non
        simulés). Les effets sous condition sont comptés au maximum.
      </p>
    </div>
  )
}
