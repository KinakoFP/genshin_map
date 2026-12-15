import { useEffect, useState, type ReactNode } from 'react'
import type { Team, TeamMember, TeamsPayload } from '../../../shared/buildTypes'
import { iconUrl, type NameIndex } from '../lib/builds'
import { useBuildNames } from '../data/buildNamesStore'

// Teams already fetched this session, by English name.
const cache = new Map<string, Promise<TeamsPayload>>()
const loadTeams = (nameEn: string): Promise<TeamsPayload> => {
  let p = cache.get(nameEn)
  if (!p) {
    p = window.api.getTeams(nameEn)
    p.catch(() => cache.delete(nameEn))
    cache.set(nameEn, p)
  }
  return p
}

/** Same slugs as genshin-builds.com: "Staff of Homa" → "staff_of_homa". */
const slug = (en: string): string =>
  en
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')

const STAT_FR: Record<string, string> = {
  'HP%': 'PV %',
  'ATK%': 'ATQ %',
  'DEF%': 'DÉF %',
  HP: 'PV',
  ATK: 'ATQ',
  DEF: 'DÉF',
  'Elemental Mastery': 'Maîtrise élémentaire',
  'Energy Recharge': "Recharge d'énergie",
  'CRIT Rate': 'Taux CRIT',
  'CRIT DMG': 'DGT CRIT',
  'Healing Bonus': 'Bonus de soins',
  'Physical DMG': 'Bonus DGT physiques',
  'Pyro DMG': 'Bonus DGT Pyro',
  'Hydro DMG': 'Bonus DGT Hydro',
  'Electro DMG': 'Bonus DGT Électro',
  'Dendro DMG': 'Bonus DGT Dendro',
  'Anemo DMG': 'Bonus DGT Anémo',
  'Geo DMG': 'Bonus DGT Géo',
  'Cryo DMG': 'Bonus DGT Cryo'
}
const stat = (s: string): string => STAT_FR[s] ?? STAT_FR[s.replace(/ Bonus$/, '')] ?? s
const SLOTS: [string, string][] = [
  ['sand', 'Sablier'],
  ['globet', 'Coupe'],
  ['goblet', 'Coupe'],
  ['circlet', 'Couronne']
]
const ROLE_ORDER: Record<string, number> = { Support: 0, 'Sub DPS': 1, 'Main DPS': 2 }

/** The site's tagged text (<b>, <skill>, <element type="pyro">, <reaction>, <stat>) as React. */
function Rich({ text: raw }: { text: string }) {
  // The site sometimes cuts a text inside a tag ("… <element type="): drop the stub.
  const text = raw.replace(/<[^>]*$/, '')
  const out: ReactNode[] = []
  const stack: { cls: string; children: ReactNode[] }[] = [{ cls: '', children: out }]
  const re = /<(\/?)([a-z]+)([^>]*)>/gi
  let last = 0
  let m: RegExpExecArray | null
  let key = 0
  while ((m = re.exec(text))) {
    stack[stack.length - 1].children.push(text.slice(last, m.index))
    last = m.index + m[0].length
    const [, closing, tag, attrs] = m
    if (closing) {
      if (stack.length > 1) {
        const node = stack.pop()!
        stack[stack.length - 1].children.push(
          <span key={key++} className={node.cls}>
            {node.children}
          </span>
        )
      }
    } else if (tag !== 'br') {
      const el = /type=["']?(\w+)/.exec(attrs)?.[1] ?? attrs.trim()
      const cls = tag === 'element' ? `rt-el rt-el--${el}` : `rt-${tag.toLowerCase()}`
      stack.push({ cls, children: [] })
    }
  }
  stack[stack.length - 1].children.push(text.slice(last))
  while (stack.length > 1) {
    const node = stack.pop()!
    stack[stack.length - 1].children.push(
      <span key={key++} className={node.cls}>
        {node.children}
      </span>
    )
  }
  return <>{out}</>
}

function useIcons(idx: NameIndex | null) {
  const find = <T extends { en: string; name: string; icon: string }>(
    rec: Record<string, T> | undefined,
    id: string,
    name?: string
  ): (T & { id: string }) | null => {
    if (!rec) return null
    for (const [k, v] of Object.entries(rec)) if (slug(v.en) === id || (name && v.name === name)) return { ...v, id: k }
    return null
  }
  return {
    avatar: (id: string, name?: string) => find(idx?.names.avatars, id, name),
    weapon: (id: string, name?: string) => find(idx?.names.weapons, id, name),
    set: (id: string, name?: string) => find(idx?.names.sets, id, name)
  }
}

function Portrait({ member, data, idx }: { member: TeamMember; data: TeamsPayload; idx: NameIndex | null }) {
  const icons = useIcons(idx)
  const info = data.characters[member.id]
  const a = icons.avatar(member.id, info?.name)
  return (
    <span className={`team-face rt-el--${member.element}`} title={info?.name ?? member.id}>
      {a ? <img src={iconUrl(a.icon)} alt="" /> : <span>{(info?.name ?? member.id).charAt(0)}</span>}
    </span>
  )
}

/** When the site gives no rotation: supports first, then sub DPS, the main DPS last. */
function derivedRotation(team: Team, data: TeamsPayload): string[] {
  const name = (m: TeamMember): string => data.characters[m.id]?.name ?? m.id
  return [...team.characters]
    .sort((a, b) => (ROLE_ORDER[a.role] ?? 1) - (ROLE_ORDER[b.role] ?? 1))
    .map((m) =>
      m.role === 'Main DPS'
        ? `<b>${name(m)}</b> : sur le terrain, enchaîne ses attaques jusqu'à ce que les bonus des autres s'arrêtent.`
        : `<b>${name(m)}</b> : <skill>compétence</skill> puis <skill>déchaînement</skill> s'il est prêt, et change de perso.`
    )
}

function MemberCard({ member, data, idx }: { member: TeamMember; data: TeamsPayload; idx: NameIndex | null }) {
  const icons = useIcons(idx)
  const info = data.characters[member.id]
  return (
    <li className="team-member">
      <div className="team-member__head">
        <Portrait member={member} data={data} idx={idx} />
        <span className="team-member__title">
          <span className="team-member__name">{info?.name ?? member.id}</span>
          <span className="team-member__role">
            {data.roles[member.role] ?? member.role}
            {member.c_min > 0 && ` · C${member.c_min} minimum`}
          </span>
        </span>
      </div>
      <div className="team-member__gear">
        {member.weapons.slice(0, 2).map((w) => {
          const site = data.weapons[w]
          const amber = icons.weapon(w, site?.name)
          return (
            <span key={w} className="team-gear" title={site?.name ?? w}>
              {amber && <img className={`build-icon rank-${amber.rank}`} src={iconUrl(amber.icon)} alt="" />}
              <span>{site?.name ?? amber?.name ?? w}</span>
            </span>
          )
        })}
        {member.artifacts.slice(0, 2).map((s) => {
          const site = data.artifacts[s]
          const amber = icons.set(s, site?.name)
          return (
            <span key={s} className="team-gear" title={site?.four_pc ?? ''}>
              {amber && <img className="build-icon" src={iconUrl(amber.icon)} alt="" />}
              <span>{site?.name ?? amber?.name ?? s} (4)</span>
            </span>
          )
        })}
      </div>
      <div className="team-member__stats">
        {SLOTS.filter(([k]) => member.main_stats[k]?.length).map(([k, label]) => (
          <span key={k}>
            <span className="team-member__slot">{label}</span> {member.main_stats[k].map(stat).join(' / ')}
          </span>
        ))}
        {member.sub_stats.length > 0 && (
          <span>
            <span className="team-member__slot">Sous-stats</span> {member.sub_stats.map(stat).join(' > ')}
          </span>
        )}
      </div>
      {member.description && (
        <p className="team-member__desc" lang="en">
          <Rich text={member.description} />
        </p>
      )}
    </li>
  )
}

/**
 * Best teams for a character (genshin-builds.com): tier, members and roles;
 * a click opens the team with each member's build and the rotation.
 */
export function TeamsGuide({ nameEn, limit }: { nameEn: string | undefined; limit?: number }) {
  const idx = useBuildNames()
  const [state, setState] = useState<{ data?: TeamsPayload; error?: string }>({})
  const [open, setOpen] = useState<number | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    setState({})
    setOpen(null)
    setAll(false)
    if (!nameEn) return setState({ error: 'Pas d’équipes connues pour ce perso.' })
    let live = true
    loadTeams(nameEn).then(
      (data) => live && setState({ data }),
      (e) => live && setState({ error: String(e) })
    )
    return () => {
      live = false
    }
  }, [nameEn])

  if (state.error) return <p className="empty-note">{state.error}</p>
  const data = state.data
  if (!data) return <p className="empty-note">Chargement des équipes…</p>
  if (data.teams.length === 0) return <p className="empty-note">Pas encore d’équipes pour ce perso.</p>

  return (
    <div className="teams">
      {(all || !limit ? data.teams : data.teams.slice(0, limit)).map((team, i) => {
        const isOpen = open === i
        const rotation = team.rotation.length > 0 ? team.rotation : derivedRotation(team, data)
        return (
          <article key={team.name + i} className={`team-card${isOpen ? ' is-open' : ''}`}>
            <button className="team-card__head" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
              <span className={`team-tier team-tier--${team.tier.toLowerCase()}`}>{team.tier}</span>
              <span className="team-card__faces">
                {team.characters.map((m) => (
                  <span key={m.id} className="team-card__slot">
                    <Portrait member={m} data={data} idx={idx} />
                    <span className="team-card__role">{(data.roles[m.role] ?? m.role).replace('DPS principal', 'DPS')}</span>
                  </span>
                ))}
              </span>
              <span className="team-card__name">
                {team.name}
                {team.is_f2p && <span className="build-tag">F2P</span>}
              </span>
            </button>
            {isOpen && (
              <div className="team-card__body">
                <p className="team-card__idea">
                  <Rich text={team.core_idea || team.description} />
                </p>
                <section>
                  <span className="eyebrow">
                    Rotation{team.rotation.length === 0 && ' · ordre général, déduit des rôles'}
                  </span>
                  <ol className="team-rotation">
                    {rotation.map((step, j) => (
                      <li key={j}>
                        <Rich text={step} />
                      </li>
                    ))}
                  </ol>
                </section>
                <section>
                  <span className="eyebrow">Build de chaque perso</span>
                  <ul className="team-members">
                    {team.characters.map((m) => (
                      <MemberCard key={m.id} member={m} data={data} idx={idx} />
                    ))}
                  </ul>
                </section>
              </div>
            )}
          </article>
        )
      })}
      {limit && !all && data.teams.length > limit && (
        <button className="ghost-btn ghost-btn--sm teams__more" onClick={() => setAll(true)}>
          Voir les {data.teams.length} équipes
        </button>
      )}
      <p className="build-source">
        Équipes : genshin-builds.com · les descriptions des persos restent en anglais
      </p>
    </div>
  )
}
