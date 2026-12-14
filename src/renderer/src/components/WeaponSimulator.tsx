import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ShowcaseAvatar, WeaponSim } from '../../../shared/buildTypes'
import { STAT_LABEL, iconUrl, statOf, weaponPick, type NameIndex } from '../lib/builds'
import type { TalentBuild } from '../lib/talentPriority'
import { TEAM, permanentBonuses, plainPassive, simulate } from '../lib/weaponSim'

// Weapon details already fetched this session (they never change).
const simCache = new Map<number, Promise<WeaponSim>>()
const loadSim = (id: number): Promise<WeaponSim> => {
  let p = simCache.get(id)
  if (!p) {
    p = window.api.getWeaponSim(id)
    p.catch(() => simCache.delete(id))
    simCache.set(id, p)
  }
  return p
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
    const advised: { id: number; label: string }[] = []
    const seen = new Set<number>()
    for (const line of build?.weapons ?? []) {
      const w = weaponPick(line, idx)
      if (!w.id || line.heading) continue
      const id = Number(w.id)
      if (seen.has(id) || idx.names.weapons[w.id]?.type !== weaponType) continue
      seen.add(id)
      advised.push({
        id,
        label: `${line.tied ? '≈' : `${line.rank}.`} ${w.name}${w.refine ? ` (${w.refine})` : ''}`
      })
    }
    const others = Object.entries(idx.names.weapons)
      // Ids past 100000 are unreleased placeholders with no stats.
      .filter(([id, w]) => w.type === weaponType && w.rank >= 3 && Number(id) < 100000 && !seen.has(Number(id)))
      .sort((a, b) => b[1].rank - a[1].rank || a[1].name.localeCompare(b[1].name))
      .map(([id, w]) => ({
        id: Number(id),
        label: `${'★'.repeat(w.rank)} ${w.name}`
      }))
    return { advised, others }
  }, [idx, build, weaponType])

  const rows = useMemo(
    () => (next ? simulate(avatar, element, current, next, refine) : []),
    [avatar, element, current, next, refine]
  )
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
      <div className="wsim-pick">
        <select
          className="quest-select"
          value={pickedId ?? ''}
          onChange={(e) => {
            const id = Number(e.target.value)
            setPickedId(id)
            setRefine(id === ownId ? (avatar.weapon?.refine ?? 1) : 1)
          }}
          aria-label="Arme à essayer"
        >
          {ownId !== null && <option value={ownId}>Ton arme : {idx?.names.weapons[String(ownId)]?.name ?? '…'}</option>}
          {options.advised.length > 0 && (
            <optgroup label="Conseillées par le build">
              {options.advised.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Autres armes">
            {options.others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </optgroup>
        </select>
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
            Les stats comptent l'arme et ses effets permanents. Les effets sous condition (en combat, après une
            compétence…) et les bonus d'équipe ne sont pas ajoutés : ils sont surlignés dans le texte.
          </p>
        </>
      )}
    </section>
  )
}
