import { useEffect, useState, type ReactNode } from 'react'
import type { MemberBuild, Team, TeamMember, TeamsPayload } from '../../../shared/buildTypes'
import { iconUrl, type NameIndex } from '../lib/builds'
import { useBuildNames } from '../data/buildNamesStore'
import { talentGuideByName, useTalentGuidesVersion } from '../data/talentPriorityStore'
import { pickBuild } from '../lib/talentPriority'
import { loadConstellations } from '../lib/constellations'
import { formatDps, loadSims, simName, teamDps } from '../lib/teamSims'
import type { TeamSims } from '../../../shared/buildTypes'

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

// Gear of members the character's page doesn't describe, by English name.
const memberCache = new Map<string, Promise<MemberBuild>>()
const loadMember = (nameEn: string): Promise<MemberBuild> => {
  let p = memberCache.get(nameEn)
  if (!p) {
    p = window.api.getMemberBuild(nameEn)
    p.catch(() => memberCache.delete(nameEn))
    memberCache.set(nameEn, p)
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
    avatar: (id: string, name?: string) => find(idx?.names.avatars, id === 'traveler' ? 'anemo_traveler_girl' : id, name),
    weapon: (id: string, name?: string) => find(idx?.names.weapons, id, name),
    set: (id: string, name?: string) => find(idx?.names.sets, id, name)
  }
}

function Portrait({ member, data, idx }: { member: TeamMember; data: TeamsPayload; idx: NameIndex | null }) {
  const icons = useIcons(idx)
  const name = memberName(member.id, data, idx)
  const a = icons.avatar(member.id, name)
  return (
    <span className={`team-face rt-el--${member.element ?? a?.element.toLowerCase() ?? ''}`} title={name}>
      {a ? <img src={iconUrl(a.icon)} alt="" /> : <span>{name.charAt(0)}</span>}
    </span>
  )
}

/** French name of a member, whether or not the site's page knows them. */
export function memberName(id: string, data: TeamsPayload, idx: NameIndex | null): string {
  if (id === 'traveler') return 'Voyageur'
  const known = data.characters[id]?.name
  if (known) return known
  const a = Object.values(idx?.names.avatars ?? {}).find((v) => slug(v.en) === id)
  return a?.name ?? id
}

/** Teams from the statistics have no name of their own: their members'. */
export const teamName = (team: Team, data: TeamsPayload, idx: NameIndex | null): string =>
  team.name || team.characters.map((m) => memberName(m.id, data, idx)).join(', ')

const shareText = (rate: number): string =>
  `${(rate * 100).toLocaleString('fr-FR', { maximumFractionDigits: rate < 0.01 ? 2 : rate < 0.1 ? 1 : 0 })} %`

/** Role on the site, else the one of the character's recommended build. */
function roleOf(m: TeamMember, data: TeamsPayload, idx: NameIndex | null): string {
  if (m.role) return (data.roles[m.role] ?? m.role).replace('DPS principal', 'DPS')
  const en = Object.values(idx?.names.avatars ?? {}).find((v) => slug(v.en) === m.id)?.en
  const guide = en ? talentGuideByName(en) : null
  const role = guide ? pickBuild(guide).role : ''
  if (!role) return ''
  if (/support|heal|shield|buff/i.test(role)) return 'Soutien'
  if (/sub|off|quick/i.test(role)) return 'Sub-DPS'
  return /dps|driver|carry/i.test(role) ? 'DPS' : 'Soutien'
}

/** When the site gives no rotation: supports first, then sub DPS, the main DPS last. */
function derivedRotation(team: Team, data: TeamsPayload, idx: NameIndex | null): string[] {
  const name = (m: TeamMember): string => memberName(m.id, data, idx)
  // The statistics list the main DPS first.
  const main = team.characters.find((m) => roleOf(m, data, idx) === 'DPS') ?? team.characters[0]
  const order = (m: TeamMember): number =>
    m === main ? 3 : (ROLE_ORDER[m.role ?? ''] ?? (roleOf(m, data, idx) === 'Soutien' ? 0 : 1))
  return [...team.characters]
    .sort((a, b) => order(a) - order(b))
    .map((m) =>
      m === main
        ? `<b>${name(m)}</b> : sur le terrain, enchaîne ses attaques jusqu'à ce que les bonus des autres s'arrêtent.`
        : `<b>${name(m)}</b> : <skill>compétence</skill> puis <skill>déchaînement</skill> s'il est prêt, et change de perso.`
    )
}

function MemberCard({ member: listed, data: page, idx }: { member: TeamMember; data: TeamsPayload; idx: NameIndex | null }) {
  const icons = useIcons(idx)
  const missing = !listed.weapons
  const en = missing ? Object.values(idx?.names.avatars ?? {}).find((v) => slug(v.en) === listed.id)?.en : undefined
  const [own, setOwn] = useState<MemberBuild | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setOwn(null)
    setFailed(missing && !!idx && !en)
    if (!en) return
    let live = true
    loadMember(en).then(
      (b) => live && setOwn(b),
      () => live && setFailed(true)
    )
    return () => {
      live = false
    }
  }, [en, missing, idx])
  const member = own ? own.member : listed
  const data: TeamsPayload = own
    ? {
        ...page,
        weapons: { ...own.weapons, ...page.weapons },
        artifacts: { ...own.artifacts, ...page.artifacts },
        roles: { ...own.roles, ...page.roles }
      }
    : page
  return (
    <li className="team-member">
      <div className="team-member__head">
        <Portrait member={member} data={data} idx={idx} />
        <span className="team-member__title">
          <span className="team-member__name">{memberName(listed.id, page, idx)}</span>
          <span className="team-member__role">
            {roleOf(member, data, idx)}
            {!own && (member.c_min ?? 0) > 0 && ` · C${member.c_min} minimum`}
          </span>
        </span>
      </div>
      {missing && !own && (
        <p className="build-note">{failed ? 'Pas de build connu pour ce perso.' : 'Chargement du build…'}</p>
      )}
      <div className="team-member__gear">
        {(member.weapons ?? []).slice(0, 2).map((w) => {
          const site = data.weapons[w]
          const amber = icons.weapon(w, site?.name)
          return (
            <span key={w} className="team-gear" title={site?.name ?? w}>
              {amber && <img className={`build-icon rank-${amber.rank}`} src={iconUrl(amber.icon)} alt="" />}
              <span>{site?.name ?? amber?.name ?? w}</span>
            </span>
          )
        })}
        {(member.artifacts ?? []).slice(0, 2).map((s) => {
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
        {SLOTS.filter(([k]) => member.main_stats?.[k]?.length).map(([k, label]) => (
          <span key={k}>
            <span className="team-member__slot">{label}</span> {member.main_stats![k].map(stat).join(' / ')}
          </span>
        ))}
        {!!member.sub_stats?.length && (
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

interface ActiveBonus {
  name: string
  members: { name: string; effect: string; talent: string }[]
}

/**
 * Team bonuses this team gets (Hexerei : Rituel secret…), read in each
 * member's talents (Project Amber): active once enough members take part.
 */
function useTeamBonuses(members: { gameId: string | undefined; name: string }[]): ActiveBonus[] {
  const key = members.map((m) => m.gameId ?? '').join(',')
  const [bonuses, setBonuses] = useState<ActiveBonus[]>([])
  useEffect(() => {
    setBonuses([])
    let live = true
    Promise.all(
      members.map((m) =>
        m.gameId ? loadConstellations(Number(m.gameId)).then((d) => d.teamBonuses ?? [], () => []) : Promise.resolve([])
      )
    ).then((lists) => {
      if (!live) return
      const byName = new Map<string, { needs: number; members: ActiveBonus['members'] }>()
      lists.forEach((list, i) => {
        for (const b of list) {
          const entry = byName.get(b.name) ?? { needs: b.needs, members: [] }
          entry.needs = Math.min(entry.needs, b.needs)
          entry.members.push({ name: members[i].name, effect: b.effect, talent: b.talent })
          byName.set(b.name, entry)
        }
      })
      setBonuses(
        [...byName].filter(([, b]) => b.members.length >= b.needs).map(([name, b]) => ({ name, members: b.members }))
      )
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return bonuses
}

/** « Hexerei : Rituel secret » → « Hexerei ». */
const bonusShort = (name: string): string => name.split(' : ')[0]

function TeamBonusTags(props: { members: { gameId: string | undefined; name: string }[] }) {
  const bonuses = useTeamBonuses(props.members)
  return (
    <>
      {bonuses.map((b) => (
        <span key={b.name} className="team-bonus-tag" title={`Bonus d'équipe actif : ${b.name}`}>
          {bonusShort(b.name)}
        </span>
      ))}
    </>
  )
}

function TeamBonusDetails(props: { members: { gameId: string | undefined; name: string }[] }) {
  const bonuses = useTeamBonuses(props.members)
  return (
    <>
      {bonuses.map((b) => (
        <section key={b.name} className="team-bonus">
          <span className="eyebrow">Bonus d’équipe · {b.name}</span>
          <ul className="team-bonus__list">
            {b.members.map((m) => (
              <li key={m.name}>
                <b>{m.name}</b> : {m.effect}
              </li>
            ))}
          </ul>
          <p className="build-note">
            Actif dès que l’équipe compte assez de persos concernés, à condition de l’avoir débloqué en jeu pour chacun
            (aptitude « {b.members[0].talent} »).
          </p>
        </section>
      ))}
    </>
  )
}

/**
 * Best teams for a character: the ones players really use in the Spiral Abyss
 * (YShelper's statistics), the site's own when those say too little; a click opens the team with each member's build and the rotation.
 */
export function TeamsGuide({ nameEn, limit }: { nameEn: string | undefined; limit?: number }) {
  const idx = useBuildNames()
  useTalentGuidesVersion()
  const [state, setState] = useState<{ data?: TeamsPayload; error?: string }>({})
  const [open, setOpen] = useState<number | null>(null)
  const [all, setAll] = useState(false)
  const [sims, setSims] = useState<TeamSims | null>(null)
  useEffect(() => {
    setSims(null)
    if (!nameEn) return
    let live = true
    loadSims(simName(nameEn)).then(
      (s) => live && setSims(s),
      () => {}
    )
    return () => {
      live = false
    }
  }, [nameEn])
  const icons = useIcons(idx)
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
        const rotation = team.rotation.length > 0 ? team.rotation : derivedRotation(team, data, idx)
        const people = team.characters.map((m) => {
          const name = memberName(m.id, data, idx)
          const a = m.id === 'traveler' ? null : icons.avatar(m.id, name)
          return { name, gameId: a?.id, sim: a ? simName(a.en) : '', rank: a?.rank ?? 5 }
        })
        const dps = teamDps(sims, people)
        return (
          <article key={i} className={`team-card${isOpen ? ' is-open' : ''}`}>
            <button className="team-card__head" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
              {team.usage ? (
                <span className={`team-rank${i === 0 ? ' is-first' : ''}`}>{i + 1}</span>
              ) : (
                <span className={`team-tier team-tier--${team.tier.toLowerCase()}`}>{team.tier}</span>
              )}
              <span className="team-card__faces">
                {team.characters.map((m) => (
                  <span key={m.id} className="team-card__slot">
                    <Portrait member={m} data={data} idx={idx} />
                    <span className="team-card__role">{roleOf(m, data, idx)}</span>
                  </span>
                ))}
              </span>
              <span className="team-card__name">
                {teamName(team, data, idx)}
                {team.is_f2p && <span className="build-tag">F2P</span>}
                {dps && (
                  <span
                    className="team-dps"
                    title={`DPS d'équipe sur une cible : médiane de ${dps.count} simulation${dps.count > 1 ? 's' : ''} gcsim publiée${dps.count > 1 ? 's' : ''} (base KQM), persos 5★ à C0`}
                  >
                    ≈ {formatDps(dps.dps)} DPS
                  </span>
                )}
                <TeamBonusTags members={people} />
                {team.usage && (
                  <span className="team-card__usage" title="Part des joueurs possédant ces quatre persos qui ont joué l’équipe aux Abysses">
                    {shareText(team.usage.rate)} de ceux qui ont ces persos
                  </span>
                )}
              </span>
            </button>
            {isOpen && (
              <div className="team-card__body">
                {team.usage && (
                  <p className="team-card__idea">
                    Jouée {Math.round(team.usage.uses).toLocaleString('fr-FR')} fois par les joueurs suivis, présente dans{' '}
                    {team.usage.cycles} des 4 derniers cycles d’Abysses.
                  </p>
                )}
                {dps && (
                  <p className="team-card__idea">
                    DPS d’équipe ≈ {formatDps(dps.dps)} sur une cible : médiane de {dps.count} simulation
                    {dps.count > 1 ? 's' : ''} gcsim publiée{dps.count > 1 ? 's' : ''} par la communauté (base KQM), avec
                    les persos 5★ à C0. Ça dépend beaucoup des builds : c’est un ordre de grandeur.
                  </p>
                )}
                <TeamBonusDetails members={people} />
                {(team.core_idea || team.description) && (
                  <p className="team-card__idea">
                    <Rich text={team.core_idea || team.description} />
                  </p>
                )}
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
        {data.teams[0].usage
          ? `Équipes classées par utilisation réelle aux Abysses${data.usage?.from ? ` (versions ${data.usage.from} à ${data.usage.to})` : ''}, YShelper · builds : genshin-builds.com, descriptions en anglais`
          : 'Pas assez de joueurs l’utilisent aux Abysses pour un classement : équipes conseillées par genshin-builds.com, descriptions en anglais'}
      </p>
    </div>
  )
}
