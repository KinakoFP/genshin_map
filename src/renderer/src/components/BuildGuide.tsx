import { useState } from 'react'
import type { ShowcaseAvatar } from '../../../shared/buildTypes'
import { useBuildNames } from '../data/buildNamesStore'
import {
  SLOT_LABEL,
  SLOT_OF,
  STAT_LABEL,
  formatStat,
  iconUrl,
  mainStatsOf,
  setCounts,
  setLineMet,
  setPick,
  statKeys,
  statOf,
  substatTotals,
  talentLevels,
  setForBonus,
  weaponPick,
  type MainSlot,
  type StatKey
} from '../lib/builds'
import { TALENT_LABEL, pickBuild, type RankedLine, type TalentGuide } from '../lib/talentPriority'

/** "OFF-FIELD DPS" → "Off-field DPS". */
const roleLabel = (role: string): string => {
  const t = role.toLowerCase().replace(/\b(dps|em|er|hp|atk|def)\b/g, (m) => m.toUpperCase())
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** The sheet's few headings, in French. */
const headingLabel = (text: string): string =>
  /^conditional/i.test(text) ? 'Selon ton équipe (voir notes) :' : text

/** "1." or "≈" in front of a ranked line. */
function Rank({ line }: { line: RankedLine }) {
  if (line.heading) return null
  return <span className="build-rank">{line.tied ? '≈' : `${line.rank}.`}</span>
}

function Mark({ ok, title }: { ok: boolean; title?: string }) {
  return (
    <span className={`build-mark ${ok ? 'is-ok' : 'is-bad'}`} title={title} aria-label={ok ? 'oui' : 'non'}>
      {ok ? '✓' : '✗'}
    </span>
  )
}

/**
 * The community build of a character (lib/talentPriority.ts), in French:
 * weapons, artifact sets, main stats, substats and talents. Given a showcase
 * character, it marks what they already have right and what to change.
 */
export function BuildGuide({
  guide,
  element,
  buildIndex,
  onBuildChange,
  mine
}: {
  guide: TalentGuide
  /** Project Amber element (Fire, Water…), for "Elemental DMG". */
  element?: string
  buildIndex?: number
  onBuildChange?: (index: number) => void
  /** A showcase character to check against the build. */
  mine?: ShowcaseAvatar
}) {
  const idx = useBuildNames()
  const [localIndex, setLocalIndex] = useState<number | undefined>(undefined)
  const chosen = buildIndex ?? localIndex
  const build = pickBuild(guide, chosen)
  const current = guide.builds.indexOf(build)
  const choose = (i: number): void => (onBuildChange ? onBuildChange(i) : setLocalIndex(i))
  const [notesOpen, setNotesOpen] = useState(false)

  const worn = mine ? setCounts(mine.artifacts) : null
  const mainOf = (slot: MainSlot): StatKey | null => {
    const a = mine?.artifacts.find((x) => SLOT_OF[x.slot] === slot)
    return a ? statOf(a.main.prop) : null
  }
  const subs = mine ? substatTotals(mine.artifacts) : null
  const levels = mine ? talentLevels(mine) : null
  const weapons = build.weapons.map((l) => weaponPick(l, idx))
  const myWeapon = mine?.weapon ? String(mine.weapon.id) : null
  const myWeaponRank = weapons.find((w) => w.id && w.id === myWeapon)
  const sets = build.artifacts.map((l) => setPick(l, idx))
  const mains = mainStatsOf(build, element)

  return (
    <div className="build">
      {guide.builds.length > 1 && (
        <div className="build-roles" role="group" aria-label="Rôle">
          {guide.builds.map((b, i) => (
            <button
              key={`${b.role}-${i}`}
              className={`region-chip${i === current ? ' is-on' : ''}`}
              aria-pressed={i === current}
              onClick={() => choose(i)}
              title={b.recommended ? 'Le rôle conseillé par la feuille' : undefined}
            >
              {roleLabel(b.role)}
              {b.recommended && ' ★'}
            </button>
          ))}
        </div>
      )}

      <section className="build-block">
        <header className="build-block__head">
          <span className="eyebrow">Armes</span>
          {mine &&
            (myWeaponRank ? (
              <span className="build-verdict is-ok">Ton arme est n° {myWeaponRank.line.rank} de la liste</span>
            ) : (
              <span className="build-verdict is-bad">Ton arme n'est pas dans la liste</span>
            ))}
        </header>
        <ol className="build-list">
          {weapons.map((w, i) =>
            w.line.heading && !/✩/.test(w.line.text) ? (
              <li key={i} className="build-list__heading">
                {headingLabel(w.line.text)}
              </li>
            ) : (
              <li key={i} className={`build-item${w.id && w.id === myWeapon ? ' is-mine' : ''}`}>
                <Rank line={w.line} />
                {w.id && idx ? (
                  <img className={`build-icon rank-${w.stars ?? 4}`} src={iconUrl(idx.names.weapons[w.id].icon)} alt="" />
                ) : (
                  <span className="build-icon build-icon--empty" />
                )}
                {w.line.heading && <span className="build-rank">·</span>}
                <span className="build-item__name">
                  {w.name}
                  {w.line.footnote && <sup title="Voir les notes">*</sup>}
                </span>
                <span className="build-item__meta">
                  {w.refine && <span className="build-tag">{w.refine}</span>}
                  {w.stars && <span className={`build-stars rank-${w.stars}`}>{'★'.repeat(w.stars)}</span>}
                  {w.id && w.id === myWeapon && <span className="build-tag build-tag--mine">ton arme</span>}
                </span>
              </li>
            )
          )}
        </ol>
      </section>

      <section className="build-block">
        <header className="build-block__head">
          <span className="eyebrow">Sets d'artéfacts</span>
          {mine &&
            worn &&
            (() => {
              const met = sets.find((p) => setLineMet(p, worn, idx?.names ?? null))
              return met ? (
                <span className="build-verdict is-ok">
                  {met.line.heading ? 'Set conditionnel (voir notes)' : `Bon set (choix n° ${met.line.rank})`}
                </span>
              ) : (
                <span className="build-verdict is-bad">Set à changer</span>
              )
            })()}
        </header>
        <ol className="build-list">
          {sets.map((p, i) =>
            p.options.length === 0 ? (
              <li key={i} className="build-list__heading">
                {headingLabel(p.line.text)}
              </li>
            ) : (
              <li key={i} className={`build-item${worn && setLineMet(p, worn, idx?.names ?? null) ? ' is-mine' : ''}`}>
                {p.line.heading ? <span className="build-rank">·</span> : <Rank line={p.line} />}
                <span className="build-sets">
                  {p.options.map((o, j) => (
                    <span key={j} className="build-set">
                      {o.id && idx ? (
                        <img className="build-icon" src={iconUrl(idx.names.sets[o.id].icon)} alt="" />
                      ) : o.bonus && idx && setForBonus(o.bonus, idx.names, worn) ? (
                        <img
                          className="build-icon build-icon--generic"
                          src={iconUrl(idx.names.sets[setForBonus(o.bonus, idx.names, worn)!].icon)}
                          alt=""
                          title="N'importe quel set avec ce bonus 2 pièces"
                        />
                      ) : (
                        <span className="build-icon build-icon--empty" />
                      )}
                      <span className="build-item__name">
                        {o.name} <span className="build-pieces">({o.pieces})</span>
                      </span>
                      {j < p.options.length - 1 && <span className="build-sep">{p.chooseTwo ? 'ou' : '+'}</span>}
                    </span>
                  ))}
                  {p.chooseTwo && <span className="build-tag">2 au choix</span>}
                  {p.line.footnote && <sup title="Voir les notes">*</sup>}
                </span>
              </li>
            )
          )}
        </ol>
      </section>

      {mains.length > 0 && (
        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Stats principales</span>
          </header>
          <ul className="build-mains">
            {mains.map((m) => {
              const have = mainOf(m.slot)
              const ok = have !== null && m.keys.includes(have)
              return (
                <li key={m.slot} className="build-main">
                  <span className="build-main__slot">{SLOT_LABEL[m.slot]}</span>
                  <span className="build-main__want">
                    {m.keys.length > 0 ? m.keys.map((k) => STAT_LABEL[k]).join(' / ') : m.text}
                  </span>
                  {mine && (
                    <span className={`build-main__have${ok ? ' is-ok' : ' is-bad'}`}>
                      {have ? STAT_LABEL[have] ?? have : '—'} <Mark ok={ok} />
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {build.substats.length > 0 && (
        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Sous-stats à viser</span>
            {mine && <span className="build-block__hint">sur tes 5 artéfacts</span>}
          </header>
          <ol className="build-list">
            {build.substats.map((line, i) => {
              const keys = statKeys(line.text, element)
              return (
                <li key={i} className="build-item build-item--stat">
                  <Rank line={line} />
                  <span className="build-item__name">
                    {keys.length > 0 ? keys.map((k) => STAT_LABEL[k]).join(' / ') : line.text}
                    {keys.length > 0 && /until|requirement/i.test(line.text) && (
                      <span className="build-item__note"> jusqu'au seuil nécessaire</span>
                    )}
                  </span>
                  {subs && keys.length > 0 && (
                    <span className="build-item__meta">
                      {keys.map((k) => (
                        <span key={k} className="build-value">
                          {formatStat(k, subs.get(k) ?? 0)}
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
        </section>
      )}

      <section className="build-block">
        <header className="build-block__head">
          <span className="eyebrow">Aptitudes à monter</span>
        </header>
        <ol className="build-list">
          {build.order.map((t) => (
            <li key={t.talent} className="build-item build-item--stat">
              <span className="build-rank">{t.rank}.</span>
              <span className="build-item__name">{TALENT_LABEL[t.talent]}</span>
              {levels && levels[t.talent] !== undefined && (
                <span className="build-item__meta">
                  <span className="build-value">Nv. {levels[t.talent]}</span>
                </span>
              )}
            </li>
          ))}
        </ol>
        {build.note && <p className="build-note">{build.note}</p>}
      </section>

      {(guide.notes || build.extra || build.tips) && (
        <section className="build-block">
          <button className="link-btn build-notes__toggle" onClick={() => setNotesOpen((v) => !v)}>
            {notesOpen ? 'Masquer les notes' : 'Notes de la feuille (en anglais)'}
          </button>
          {notesOpen && (
            <div className="build-notes">
              {[build.extra, build.tips, guide.notes].filter(Boolean).join('\n\n')}
            </div>
          )}
        </section>
      )}

      <p className="build-source">
        Build de la communauté (Genshin Impact Helper Team){guide.version ? `, mis à jour pour la ${guide.version}` : ''}.
      </p>
    </div>
  )
}
