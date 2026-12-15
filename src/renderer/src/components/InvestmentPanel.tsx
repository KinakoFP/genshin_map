import { useEffect, useMemo, useState } from 'react'
import type { ConstellationData, ShowcaseAvatar, WeaponSim } from '../../../shared/buildTypes'
import { weaponPick, type NameIndex } from '../lib/builds'
import { loadConstellations } from '../lib/constellations'
import { formatGain } from '../lib/damage'
import { COST_LABEL, investments } from '../lib/investment'
import type { TalentBuild } from '../lib/talentPriority'
import { loadSim } from './WeaponSimulator'

/**
 * « Meilleur investissement »: a showcase character's upgrades ranked by
 * estimated damage for what they cost (lib/investment.ts).
 */
export function InvestmentPanel({
  avatar,
  build,
  element,
  weaponType,
  rarity,
  idx
}: {
  avatar: ShowcaseAvatar
  build: TalentBuild
  element: string
  weaponType: string
  rarity: number
  idx: NameIndex | null
}) {
  const [cons, setCons] = useState<ConstellationData | null>(null)
  const [current, setCurrent] = useState<WeaponSim | null>(null)
  const [best, setBest] = useState<WeaponSim | null>(null)

  // The build's first weapon of the character's type.
  const bestId = useMemo(() => {
    if (!idx) return null
    for (const line of build.weapons) {
      if (line.heading) continue
      const w = weaponPick(line, idx)
      if (w.id && idx.names.weapons[w.id]?.type === weaponType) return Number(w.id)
    }
    return null
  }, [build, idx, weaponType])

  useEffect(() => {
    let live = true
    setCons(null)
    loadConstellations(avatar.id)
      .then((d) => live && setCons(d))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [avatar.id])
  useEffect(() => {
    let live = true
    setCurrent(null)
    if (avatar.weapon)
      loadSim(avatar.weapon.id)
        .then((s) => live && setCurrent(s))
        .catch(() => {})
    return () => {
      live = false
    }
  }, [avatar.weapon?.id])
  useEffect(() => {
    let live = true
    setBest(null)
    if (bestId)
      loadSim(bestId)
        .then((s) => live && setBest(s))
        .catch(() => {})
    return () => {
      live = false
    }
  }, [bestId])

  const list = useMemo(
    () => investments({ avatar, build, element, cons, current, best, rarity }),
    [avatar, build, element, cons, current, best, rarity]
  )
  if (!cons) return <p className="empty-note">Calcul en cours…</p>
  if (!list.length) return <p className="build-note">Plus grand-chose à gagner : ce perso est au maximum de ce qui est chiffrable.</p>
  return (
    <>
      <ol className="invest">
        {list.slice(0, 6).map((x, i) => (
          <li key={x.key} className={`invest-item${i === 0 ? ' is-best' : ''}`}>
            <div className="invest-item__main">
              <span className="invest-item__title">{x.title}</span>
              <span className="invest-item__cost">{x.cost}</span>
            </div>
            <span className={`invest-tier invest-tier--${x.tier}`}>{COST_LABEL[x.tier]}</span>
            <span className="invest-item__gain">{formatGain(x.gain)}</span>
          </li>
        ))}
      </ol>
      <p className="build-note">
        Classé par gain de dégâts estimé pour ce que ça coûte : un petit gain bon marché passe avant un gros gain qui
        demande des vœux.
      </p>
    </>
  )
}
