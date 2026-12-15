import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ShowcaseAvatar, WeaponSim } from '../../../shared/buildTypes'
import { STAT_LABEL, iconUrl, statOf, weaponPick, type NameIndex } from '../lib/builds'
import type { TalentBuild } from '../lib/talentPriority'
import { TEAM, permanentBonuses, plainPassive, simulate } from '../lib/weaponSim'
import { EFFECT_LABEL, damageProfile, formatGain, gainOf, hasFlatDamage, isSupport, weaponDamage, type Effect } from '../lib/damage'

// Weapon details already fetched this session (they never change).
const simCache = new Map<number, Promise<WeaponSim>>()
export const loadSim = (id: number): Promise<WeaponSim> => {
  let p = simCache.get(id)
  if (!p) {
    p = window.api.getWeaponSim(id)
    p.catch(() => simCache.delete(id))
    simCache.set(id, p)
  }
  return p
}

/** Several weapons' details, as they arrive. */
function useWeaponSims(ids: number[]): Map<number, WeaponSim> {
  const [sims, setSims] = useState<Map<number, WeaponSim>>(new Map())
  const key = ids.join(',')
  useEffect(() => {
    let live = true
    for (const id of ids)
      loadSim(id)
        .then((s) => live && setSims((m) => (m.has(id) ? m : new Map(m).set(id, s))))
        .catch(() => {})
    return () => {
      live = false
    }
  }, [key])
  return sims
}

const effectText = (e: Effect): string => {
  const pct = e.key !== 'ELEMENT_MASTERY'
  const v = pct ? `${(e.value * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %` : `${Math.round(e.value)}`
  const label = EFFECT_LABEL[e.key] ?? STAT_LABEL[e.key as keyof typeof STAT_LABEL] ?? e.key
  return `${label} +${v}${e.partial ? ` (${e.partial})` : ''}`
}

function useWeaponSim(id: number | null): WeaponSim | null {
  const [sim, setSim] = useState<WeaponSim | null>(null)
  useEffect(() => {
    setSim(null)
    if (id === null) return
    let live = true
    loadSim(id)
      .then((s) => live && setSim(s))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [id])
  return sim
}

/** Passive text with its values highlighted and team effects marked. */
function Passive({ text }: { text: string }) {
  const sentences = text
    .replace(/\{NON_BREAK_SPACE\}/g, ' ')
    .replace(/^#/, '')
    .split(/(?<=\.)\s+/)
  return (
    <p className="wsim-passive__text">
      {sentences.map((s, i) => {
        const parts: ReactNode[] = []
        const re = /<color=[^>]*>(.*?)<\/color>/g
        let last = 0
        let m: RegExpExecArray | null
        while ((m = re.exec(s))) {
          parts.push(s.slice(last, m.index))
          parts.push(
            <strong key={m.index} className="wsim-value">
              {m[1]}
            </strong>
          )
          last = m.index + m[0].length
        }
        parts.push(s.slice(last))
        const team = TEAM.test(plainPassive(s))
        return (
          <span
            key={i}
            className={team ? 'wsim-team' : undefined}
            title={team ? "Profite aussi à l'équipe" : undefined}
          >
            {parts}{' '}
          </span>
        )
      })}
    </p>
  )
}

const fmt = (v: number, percent: boolean): string =>
  percent ? `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %` : Math.round(v).toLocaleString('fr-FR')

const TYPE_LABEL: Record<string, string> = {
  WEAPON_SWORD_ONE_HAND: 'Épée à une main',
  WEAPON_CLAYMORE: 'Épée à deux mains',
  WEAPON_POLE: "Arme d'hast",
  WEAPON_BOW: 'Arc',
  WEAPON_CATALYST: 'Catalyseur'
}

/** A weapon's substat line, e.g. « Taux CRIT 22,1 % ». */
function subLine(sim: WeaponSim): string | null {
  if (!sim.sub) return null
  const key = statOf(sim.sub.prop)
  const flat = key === 'ELEMENT_MASTERY'
  return `${STAT_LABEL[key] ?? sim.sub.prop} ${fmt(flat ? sim.sub.value : sim.sub.value * 100, !flat)}`
}

/** The weapon's page as in game: name, picture, main stat, substat, passive, story. */
function WeaponCard({ id, refine, anchor }: { id: number; refine: number; anchor: DOMRect }) {
  const sim = useWeaponSim(id)
  const width = 300
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, anchor.left + anchor.width / 2 - width / 2))
  const below = anchor.bottom + 8
  const style: CSSProperties =
    below + 360 < window.innerHeight
      ? { left, top: below, width }
      : { left, bottom: window.innerHeight - anchor.top + 8, width }
  const text = sim?.passive.ranks[Math.min(refine, sim.passive.ranks.length) - 1] ?? ''
  return createPortal(
    <div className={`wcard rank-${sim?.rank ?? 4}`} style={style} role="tooltip">
      {!sim ? (
        <p className="wcard__loading">Chargement…</p>
      ) : (
        <>
          <header className="wcard__head">
            <span className="wcard__name">{sim.name}</span>
          </header>
          <div className="wcard__hero">
            <div className="wcard__stats">
              <span className="wcard__type">{TYPE_LABEL[sim.type] ?? ''}</span>
              <span className="wcard__label">ATQ de base</span>
              <span className="wcard__main">{Math.round(sim.baseAtk)}</span>
              {sim.sub && (
                <>
                  <span className="wcard__label">{STAT_LABEL[statOf(sim.sub.prop)] ?? ''}</span>
                  <span className="wcard__sub">{subLine(sim)?.replace(/^.* (?=[\d])/, '')}</span>
                </>
              )}
              <span className="wcard__stars">{'★'.repeat(sim.rank)}</span>
            </div>
            <img className="wcard__img" src={iconUrl(sim.icon)} alt="" />
          </div>
          <div className="wcard__body">
            <span className="wcard__level">
              Nv. 90/90 · Raffinement {refine}
            </span>
            {sim.passive.name && <span className="wcard__passive-name">{sim.passive.name}</span>}
            {text && <Passive text={text} />}
            {sim.description && <p className="wcard__desc">{plainPassive(sim.description)}</p>}
          </div>
        </>
      )}
    </div>,
    document.body
  )
}

/** Tiles of weapons to try: yours, the build's in its order, then the rest of the type. */
function WeaponGrid({
  idx,
  ownId,
  ownRefine,
  advised,
  others,
  picked,
  onPick,
  gains
}: {
  idx: NameIndex
  ownId: number | null
  ownRefine: number
  advised: { id: number; badge: string }[]
  others: { id: number; badge: string }[]
  picked: number | null
  onPick: (id: number) => void
  /** Estimated damage change against the worn weapon (R1, yours at its refinement). */
  gains: Map<number, number>
}) {
  const [hover, setHover] = useState<{ id: number; rect: DOMRect } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const tile = (id: number, badge: string, own = false) => {
    const w = idx.names.weapons[String(id)]
    if (!w) return null
    return (
      <button
        key={`${own ? 'own' : 'w'}${id}`}
        className={`wsim-tile rank-${w.rank}${picked === id ? ' is-on' : ''}${own ? ' is-own' : ''}`}
        onClick={() => onPick(id)}
        onMouseEnter={(e) => {
          setHover({ id, rect: e.currentTarget.getBoundingClientRect() })
          loadSim(id).catch(() => {})
        }}
        onMouseLeave={() => setHover(null)}
        onFocus={(e) => setHover({ id, rect: e.currentTarget.getBoundingClientRect() })}
        onBlur={() => setHover(null)}
        aria-label={w.name}
        aria-pressed={picked === id}
      >
        <img src={iconUrl(w.icon)} alt="" loading="lazy" />
        {badge && <span className="wsim-tile__badge">{badge}</span>}
        {own && <span className="wsim-tile__badge wsim-tile__badge--own">Toi</span>}
        {!own && gains.has(id) && (
          <span className={`wsim-tile__gain${gains.get(id)! >= 0.005 ? ' is-up' : gains.get(id)! <= -0.005 ? ' is-down' : ''}`}>
            {formatGain(gains.get(id)!)}
          </span>
        )}
      </button>
    )
  }
  return (
    <div className="wsim-grid-wrap">
      <div className="wsim-grid">
        {ownId !== null && tile(ownId, '', true)}
        {advised.map((o) => tile(o.id, o.badge))}
      </div>
      {others.length > 0 && (
        <>
          <button className="link-btn wsim-more" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
            {showAll ? 'Masquer les autres armes' : `Autres armes du type (${others.length})`}
          </button>
          {showAll && <div className="wsim-grid">{others.map((o) => tile(o.id, ''))}</div>}
        </>
      )}
      {hover && <WeaponCard id={hover.id} refine={hover.id === ownId ? ownRefine : 1} anchor={hover.rect} />}
    </div>
  )
}

/**
 * « Essayer une autre arme »: pick any weapon of the character's type (the
 * build's first), see the final stats change and what its passive does.
 */
export function WeaponSimulator({
  avatar,
  element,
  weaponType,
  build,
  idx
}: {
  avatar: ShowcaseAvatar
  element: string
  weaponType: string
  build: TalentBuild | null
  idx: NameIndex | null
}) {
  const ownId = avatar.weapon?.id ?? null
  const [pickedId, setPickedId] = useState<number | null>(ownId)
  const [refine, setRefine] = useState(avatar.weapon?.refine ?? 1)
  const current = useWeaponSim(ownId)
  const next = useWeaponSim(pickedId)

  // The build's weapons first (in its order), then every other weapon of the type.
  const options = useMemo(() => {
    if (!idx) return { advised: [], others: [] }
    const advised: { id: number; badge: string }[] = []
    const seen = new Set<number>()
    for (const line of build?.weapons ?? []) {
      const w = weaponPick(line, idx)
      if (!w.id || line.heading) continue
      const id = Number(w.id)
      if (seen.has(id) || idx.names.weapons[w.id]?.type !== weaponType) continue
      seen.add(id)
      advised.push({ id, badge: line.tied ? '≈' : String(line.rank) })
    }
    const others = Object.entries(idx.names.weapons)
      // Ids past 100000 are unreleased placeholders with no stats.
      .filter(([id, w]) => w.type === weaponType && w.rank >= 3 && Number(id) < 100000 && !seen.has(Number(id)))
      .sort((a, b) => b[1].rank - a[1].rank || a[1].name.localeCompare(b[1].name))
      .map(([id]) => ({ id: Number(id), badge: '' }))
    return { advised, others }
  }, [idx, build, weaponType])

  const rows = useMemo(
    () => (next ? simulate(avatar, element, current, next, refine) : []),
    [avatar, element, current, next, refine]
  )

  // Estimated damage of each weapon against the worn one (lib/damage.ts).
  const profile = useMemo(() => damageProfile(build, element), [build, element])
  const tileIds = useMemo(() => options.advised.map((o) => o.id), [options])
  const tileSims = useWeaponSims(tileIds)
  const baseline = useMemo(
    () =>
      current && avatar.weapon ? weaponDamage(avatar, element, profile, current, current, avatar.weapon.refine, build).index : 0,
    [avatar, element, profile, current, build]
  )
  const gains = useMemo(() => {
    const m = new Map<number, number>()
    if (!baseline) return m
    for (const [id, sim] of tileSims) m.set(id, gainOf(baseline, weaponDamage(avatar, element, profile, current, sim, 1, build).index))
    return m
  }, [tileSims, baseline, avatar, element, profile, current, build])
  const pickedDamage = useMemo(
    () => (next && baseline ? weaponDamage(avatar, element, profile, current, next, refine, build) : null),
    [next, baseline, avatar, element, profile, current, refine, build]
  )
  const pickedGain = pickedDamage ? gainOf(baseline, pickedDamage.index) : null
  const SCALING_LABEL = { ATK: 'ATQ', HP: 'PV', DEF: 'DÉF', EM: 'maîtrise élémentaire' }
  const same = pickedId === ownId && refine === (avatar.weapon?.refine ?? 1)
  const passiveText = next?.passive.ranks[Math.min(refine, next.passive.ranks.length) - 1] ?? ''
  const applied = next ? permanentBonuses(passiveText, element) : []
  const hasTeam = TEAM.test(plainPassive(passiveText))
  const conditional = plainPassive(passiveText).length > 0 && applied.length === 0
  const rankInBuild = options.advised.findIndex((o) => o.id === pickedId)

  return (
    <section className="build-block wsim">
      <header className="build-block__head">
        <span className="eyebrow">Essayer une autre arme</span>
        <span className="build-block__hint">au niveau 90</span>
      </header>
      {idx && (
        <WeaponGrid
          idx={idx}
          ownId={ownId}
          ownRefine={avatar.weapon?.refine ?? 1}
          advised={options.advised}
          others={options.others}
          picked={pickedId}
          gains={gains}
          onPick={(id) => {
            setPickedId(id)
            setRefine(id === ownId ? (avatar.weapon?.refine ?? 1) : 1)
          }}
        />
      )}
      <div className="wsim-pick">
        <span className="wsim-pick__label">Raffinement</span>
        <div className="wsim-refine" role="group" aria-label="Raffinement">
          {[1, 2, 3, 4, 5].map((r) => (
            <button key={r} className={`wsim-refine__btn${r === refine ? ' is-on' : ''}`} onClick={() => setRefine(r)}>
              R{r}
            </button>
          ))}
        </div>
      </div>

      {!next ? (
        <p className="empty-note">Chargement de l'arme…</p>
      ) : (
        <>
          <div className="wsim-weapon">
            <img className={`build-icon rank-${next.rank}`} src={iconUrl(next.icon)} alt="" />
            <span className="showcase-weapon__text">
              <span className="build-item__name">{next.name}</span>
              <span className="build-item__note">
                ATQ de base {Math.round(next.baseAtk)}
                {next.sub &&
                  ` · ${STAT_LABEL[statOf(next.sub.prop)] ?? next.sub.prop} ${fmt(
                    statOf(next.sub.prop) === 'ELEMENT_MASTERY' ? next.sub.value : next.sub.value * 100,
                    statOf(next.sub.prop) !== 'ELEMENT_MASTERY'
                  )}`}
                {rankInBuild >= 0 && ' · conseillée par le build'}
              </span>
            </span>
          </div>

          {pickedDamage && (
            <div className={`wsim-dps${!same && pickedGain !== null ? (pickedGain >= 0.005 ? ' is-up' : pickedGain <= -0.005 ? ' is-down' : '') : ''}`}>
              <span className="wsim-dps__label">Dégâts estimés</span>
              <strong className="wsim-dps__value">{same ? 'ton arme' : formatGain(pickedGain ?? 0)}</strong>
              <span className="wsim-dps__hint">
                {same ? 'base de comparaison' : 'par rapport à ton arme'} · selon {SCALING_LABEL[profile.scaling]}
                {profile.crit ? ', CRIT' : ''}
                {profile.amplify ? ', réaction amplifiée' : ''}
              </span>
              {isSupport(build) && (
                <span className="wsim-dps__effects is-warn">
                  Rôle de soutien : le chiffre compte ses propres dégâts, pas ses buffs ni ses soins pour l’équipe.
                </span>
              )}
              {hasFlatDamage(passiveText) && (
                <span className="wsim-dps__effects is-warn">
                  Une partie de l’effet (DGT ajoutés selon une stat) n’est pas chiffrée : l’arme vaut plus que ce chiffre.
                </span>
              )}
              {pickedDamage.effects.length > 0 && (
                <span className="wsim-dps__effects">
                  En combat, compté au maximum : {pickedDamage.effects.map(effectText).join(' · ')}
                </span>
              )}
            </div>
          )}

          {!same && (
            <ul className="wsim-stats">
              {rows.map((r) => {
                const delta = r.after - r.before
                const shown = Math.abs(delta) >= (r.percent ? 0.05 : 0.5)
                return (
                  <li key={r.key} className={`wsim-stat${shown ? (delta > 0 ? ' is-up' : ' is-down') : ''}`}>
                    <span className="showcase-stat__label">{r.label}</span>
                    <span className="wsim-stat__before">{fmt(r.before, r.percent)}</span>
                    <span className="wsim-stat__arrow">→</span>
                    <span className="wsim-stat__after">{fmt(r.after, r.percent)}</span>
                    <span className="wsim-stat__delta">
                      {shown ? `${delta > 0 ? '+' : '−'}${fmt(Math.abs(delta), r.percent)}` : ''}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {next.passive.ranks.length > 0 && (
            <div className="wsim-passive">
              <span className="wsim-passive__name">
                {next.passive.name} · R{refine}
              </span>
              <div className="wsim-badges">
                {applied.map((b) => (
                  <span key={b.key} className="build-tag build-tag--mine">
                    {STAT_LABEL[b.key]} +
                    {fmt(b.key === 'ELEMENT_MASTERY' ? b.value : b.value * 100, b.key !== 'ELEMENT_MASTERY')} compté
                  </span>
                ))}
                {hasTeam && <span className="build-tag wsim-tag--team">Bonus d'équipe</span>}
                {conditional && <span className="build-tag">Effet sous condition, hors stats</span>}
              </div>
              <Passive text={passiveText} />
            </div>
          )}
          <p className="build-note">
            Les stats comptent l'arme et ses effets permanents. Les dégâts estimés ajoutent ses effets en combat au
            maximum (cumuls, ennemi touché…), avec les bonus habituels d'une équipe ; c'est un indice pour comparer, pas
            un vrai DPS : la rotation n'est pas simulée. Les pourcentages sur les tuiles comparent en R1.
          </p>
        </>
      )}
    </section>
  )
}
