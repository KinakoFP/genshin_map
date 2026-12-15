import { useEffect, useMemo, useState } from 'react'
import type { Banner, ConstellationData, Showcase, TeamsPayload, WeaponSim } from '../../../shared/buildTypes'
import { useBuildNames } from '../data/buildNamesStore'
import { talentGuideByName, useTalentGuidesVersion } from '../data/talentPriorityStore'
import { UPCOMING_CHARACTERS } from '../data/upcoming'
import { usePersistentState } from '../hooks/usePersistentState'
import { iconUrl, type NameIndex } from '../lib/builds'
import { constellationGains, loadConstellations } from '../lib/constellations'
import { damageProfile, formatGain, weaponDamage } from '../lib/damage'
import { pickBuild } from '../lib/talentPriority'
import { teamName } from './TeamsGuide'
import { loadSim } from './WeaponSimulator'

/** genshin-builds.com slug of an English name ("Hu Tao" → "hu_tao"). */
const slug = (en: string): string =>
  en
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')

/** « de Amber » → « d’Amber ». */
const de = (name: string): string => (/^[aeiouyhéèêâîôû]/i.test(name) ? `d’${name}` : `de ${name}`)

type Verdict = { text: string; gain: number | null; tone: 'good' | 'ok' | 'muted' }

/** A featured character: next constellation if you have them, else the teams they'd join. */
function useCharacterVerdict(id: number, idx: NameIndex | null, showcase: Showcase | null): Verdict | null {
  const [cons, setCons] = useState<ConstellationData | null>(null)
  const [teams, setTeams] = useState<TeamsPayload | null>(null)
  const guidesVersion = useTalentGuidesVersion()
  const info = idx?.names.avatars[String(id)]
  const mine = showcase?.avatars.find((a) => a.id === id) ?? null
  const shown = showcase?.player.shown.some((s) => s.id === id) ?? false

  useEffect(() => {
    let live = true
    if (mine)
      loadConstellations(id)
        .then((d) => live && setCons(d))
        .catch(() => {})
    else if (info?.en)
      window.api
        .getTeams(info.en)
        .then((d) => live && setTeams(d))
        .catch(() => {})
    return () => {
      live = false
    }
  }, [id, !!mine, info?.en])

  return useMemo(() => {
    if (!info) return null
    if (mine) {
      if (mine.constellation >= 6) return { text: 'Tu l’as déjà C6', gain: null, tone: 'muted' }
      if (!cons) return { text: `Tu l’as (C${mine.constellation})…`, gain: null, tone: 'muted' }
      const guide = talentGuideByName(info.en)
      const build = guide ? pickBuild(guide) : null
      const g = constellationGains(cons, mine, build, info.element)[mine.constellation]
      return g?.total && g.total > 0.004
        ? { text: `Tu l’as (C${mine.constellation}) : C${mine.constellation + 1}${g.more ? ', au moins' : ''}`, gain: g.total, tone: 'good' }
        : { text: `Tu l’as (C${mine.constellation}) : C${mine.constellation + 1} ${g?.more ? 'ajoute des dégâts non chiffrables' : 'surtout utilitaire'}`, gain: null, tone: 'ok' }
    }
    if (shown) return { text: 'Tu l’as (détails cachés dans ta vitrine)', gain: null, tone: 'muted' }
    // Not owned: the best teams it leads or joins with characters you have.
    const owned = new Set(
      [...(showcase?.avatars.map((a) => a.id) ?? []), ...(showcase?.player.shown.map((s) => s.id) ?? [])]
        .map((a) => idx?.names.avatars[String(a)]?.en)
        .filter((n): n is string => !!n)
        .map(slug)
    )
    if (!teams) return { text: 'Nouveau perso pour toi', gain: null, tone: 'ok' }
    const self = slug(info.en)
    const playable = teams.teams.filter((t) => t.characters.every((m) => m.id === self || owned.has(m.id)))
    return {
      text: playable.length
        ? `Nouveau perso : ${playable.length} de ses ${teams.teams.length} meilleures équipes jouables avec tes persos (${teamName(playable[0], teams, idx)})`
        : `Nouveau perso : il te manque des persos pour ses meilleures équipes`,
      gain: null,
      tone: playable.length ? 'good' : 'ok'
    }
  }, [info, mine, shown, cons, teams, showcase, idx, guidesVersion])
}

/** A featured weapon: the best gain among your showcase characters who can hold it. */
function useWeaponVerdict(id: number, idx: NameIndex | null, showcase: Showcase | null): Verdict | null {
  const [sims, setSims] = useState<Map<number, WeaponSim>>(new Map())
  const guidesVersion = useTalentGuidesVersion()
  const w = idx?.names.weapons[String(id)]
  const holders = useMemo(
    () => (showcase?.avatars ?? []).filter((a) => a.weapon && idx?.names.avatars[String(a.id)]?.weaponType === w?.type),
    [showcase, idx, w]
  )
  const need = useMemo(() => [id, ...holders.map((a) => a.weapon!.id)], [id, holders])
  useEffect(() => {
    let live = true
    for (const n of need)
      loadSim(n)
        .then((s) => live && setSims((m) => (m.has(n) ? m : new Map(m).set(n, s))))
        .catch(() => {})
    return () => {
      live = false
    }
  }, [need.join(',')])

  return useMemo(() => {
    if (!w) return null
    if (!holders.length) return { text: 'Aucun perso de ta vitrine ne peut la porter', gain: null, tone: 'muted' }
    const next = sims.get(id)
    if (!next) return { text: 'Calcul…', gain: null, tone: 'muted' }
    let best: { name: string; gain: number } | null = null
    for (const a of holders) {
      const info = idx!.names.avatars[String(a.id)]
      const current = sims.get(a.weapon!.id) ?? null
      if (!current || a.weapon!.id === id) continue
      const guide = talentGuideByName(info.en)
      const build = guide ? pickBuild(guide) : null
      const profile = damageProfile(build, info.element)
      const now = weaponDamage(a, info.element, profile, current, current, a.weapon!.refine, build).index
      const after = weaponDamage(a, info.element, profile, current, next, 1, build).index
      const gain = now > 0 ? after / now - 1 : 0
      if (!best || gain > best.gain) best = { name: info.name, gain }
    }
    if (!best) return { text: 'Déjà portée par ton perso', gain: null, tone: 'muted' }
    return best.gain > 0.004
      ? { text: `Le plus utile pour ${best.name}`, gain: best.gain, tone: 'good' }
      : { text: `Pas mieux que l’arme actuelle ${de(best.name)}`, gain: best.gain, tone: 'ok' }
  }, [w, holders, sims, id, idx, guidesVersion])
}

function Featured({
  kind,
  id,
  idx,
  showcase
}: {
  kind: 'character' | 'weapon'
  id: number
  idx: NameIndex | null
  showcase: Showcase | null
}) {
  const charVerdict = useCharacterVerdict(kind === 'character' ? id : -1, idx, showcase)
  const weaponVerdict = useWeaponVerdict(kind === 'weapon' ? id : -1, idx, showcase)
  const verdict = kind === 'character' ? charVerdict : weaponVerdict
  const item = kind === 'character' ? idx?.names.avatars[String(id)] : idx?.names.weapons[String(id)]
  if (!item) return null
  return (
    <li className={`banner-item is-${verdict?.tone ?? 'muted'}`}>
      <img className={`banner-item__icon rank-${'rank' in item ? item.rank : 5}`} src={iconUrl(item.icon)} alt="" />
      <div className="banner-item__main">
        <span className="banner-item__name">{item.name}</span>
        <span className="banner-item__verdict">{verdict?.text ?? '…'}</span>
      </div>
      {verdict?.gain !== null && verdict?.gain !== undefined && (
        <span className={`banner-item__gain${verdict.gain > 0.004 ? ' is-up' : ''}`}>{formatGain(verdict.gain)}</span>
      )}
    </li>
  )
}

const KIND_LABEL: Record<Banner['kind'], string> = {
  character: 'Bannière de perso',
  weapon: 'Bannière d’armes',
  chronicled: 'Vœu chronique'
}

/**
 * « Bannières en cours »: what each featured 5★ is worth on your account —
 * the next constellation's gain if you have the character, the teams they'd
 * join if not, and for weapons the best gain among your characters.
 */
export function BannerValue() {
  const idx = useBuildNames()
  const [uid] = usePersistentState<string>('showcaseUid', '')
  const [banners, setBanners] = useState<Banner[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showcase, setShowcase] = useState<Showcase | null>(null)
  useEffect(() => {
    window.api.getBanners().then(
      (d) => setBanners(d.banners),
      (e) => setError(String(e))
    )
  }, [])
  useEffect(() => {
    if (uid)
      window.api
        .getShowcase(uid)
        .then(setShowcase)
        .catch(() => {})
  }, [uid])

  if (error) return <p className="empty-note">{error}</p>
  if (!banners) return <p className="empty-note">Chargement des bannières…</p>
  const now = Date.now()
  const live = banners.filter((b) => !b.end || b.end > now)
  const upcoming = idx
    ? UPCOMING_CHARACTERS.filter((c) => c.rarity === 5 && c.release && new Date(c.release).getTime() > now - 21 * 86400000)
        .map((c) => Object.entries(idx.names.avatars).find(([, a]) => a.name === c.name)?.[0])
        .filter((id): id is string => !!id)
    : []

  return (
    <div className="banners">
      {!uid && <p className="build-note">Ajoute ton UID dans « Vitrine et builds » pour voir ce que chaque bannière t’apporte.</p>}
      {live.length === 0 && (
        <p className="build-note">
          Pas de bannière en cours (mise à jour en préparation) : les prochaines apparaissent ici dès leur ouverture.
        </p>
      )}
      {live.map((b) => {
        const fives = [
          ...b.characters.filter((c) => c.rarity >= 5).map((c) => ({ kind: 'character' as const, id: c.id })),
          ...b.weapons.filter((w) => w.rarity >= 5).map((w) => ({ kind: 'weapon' as const, id: w.id }))
        ]
        return (
          <section key={b.id} className="banner">
            <span className="banner__head">
              {KIND_LABEL[b.kind]}
              {b.end && <span> · jusqu’au {new Date(b.end).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span>}
            </span>
            <ul className="banner__list">
              {fives.map((f) => (
                <Featured key={`${f.kind}${f.id}`} kind={f.kind} id={f.id} idx={idx} showcase={showcase} />
              ))}
            </ul>
          </section>
        )
      })}
      {live.length === 0 && upcoming.length > 0 && (
        <section className="banner">
          <span className="banner__head">Persos à venir</span>
          <ul className="banner__list">
            {upcoming.map((id) => (
              <Featured key={id} kind="character" id={Number(id)} idx={idx} showcase={showcase} />
            ))}
          </ul>
        </section>
      )}
      <p className="build-source">Bannières : api.ennead.cc (calendrier HoYoLAB) · gains estimés sur ta vitrine</p>
    </div>
  )
}
