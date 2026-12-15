import { useMemo } from 'react'
import { CHARACTERS } from '../data/charactersData'
import { useCharacterDataVersion } from '../data/characterStore'
import { usePersistentState } from '../hooks/usePersistentState'
import { materialIconUrl } from '../lib/characterCost'
import { talentDomains, weaponDomains, weeklyBosses, weekKey, type DomainLine } from '../lib/dailyPlan'
import { DAY_LABELS } from '../lib/domainToday'
import { CharacterAvatar } from './CharacterAvatar'

/** The game day turns at 04:00, like the domains. */
const gameNow = (): Date => new Date(Date.now() - 4 * 3600 * 1000)

function Faces({ names }: { names: string[] }) {
  return (
    <span className="plan-faces">
      {names.slice(0, 5).map((n) => {
        const c = CHARACTERS.find((x) => x.name === n)
        return c ? (
          <span key={n} className="plan-face" title={n}>
            <CharacterAvatar character={c} />
          </span>
        ) : (
          <span key={n} className="plan-name">
            {n}
          </span>
        )
      })}
      {names.length > 5 && <span className="plan-more">+{names.length - 5}</span>}
    </span>
  )
}

function DomainRow({ line, kind }: { line: DomainLine; kind: 'talent' | 'weapon' }) {
  return (
    <li className={`plan-row${line.openToday ? ' is-open' : ''}`}>
      <img className="plan-icon" src={materialIconUrl(line.material.id)} alt="" />
      <span className="plan-row__text">
        <span className="plan-row__name">
          {kind === 'talent' ? `Livres « ${line.family} »` : line.material.name}
        </span>
        <span className="plan-row__note">
          {line.openToday ? 'Ouvert aujourd’hui' : `Ouvert ${line.days}`}
          {kind === 'weapon' && ` · ${line.forNames.join(', ')}`}
        </span>
      </span>
      {kind === 'talent' && <Faces names={line.forNames} />}
    </li>
  )
}

/**
 * « Plan du jour »: for the characters and weapons in « Farmer pour… », which
 * domains are open today, which weekly bosses are left this week, and where
 * the day's resin is best spent. Opens by itself once a day (App.tsx).
 */
export function DailyPlan({
  teamNames,
  weaponNames,
  onClose
}: {
  teamNames: string[]
  weaponNames: string[]
  onClose: () => void
}) {
  const dataVersion = useCharacterDataVersion()
  const now = gameNow()
  const day = now.getDay()
  const talents = useMemo(() => talentDomains(teamNames, now), [teamNames, day, dataVersion])
  const weapons = useMemo(() => weaponDomains(weaponNames, now), [weaponNames, day, dataVersion])
  const bosses = useMemo(() => weeklyBosses(teamNames), [teamNames, dataVersion])

  const week = weekKey()
  const [weekly, setWeekly] = usePersistentState<{ week: string; done: string[] }>('weeklyBossesDone', {
    week,
    done: []
  })
  const done = weekly.week === week ? weekly.done : []
  const toggleBoss = (boss: string): void =>
    setWeekly({ week, done: done.includes(boss) ? done.filter((b) => b !== boss) : [...done, boss] })

  // Where the resin goes first: today's domains (only today), then the weekly
  // bosses left (the first 3 of the week cost half), then today's weapon domains.
  const priorities: { title: string; detail: string; cost: string }[] = []
  for (const t of talents.filter((l) => l.openToday))
    priorities.push({ title: `Domaine d’aptitudes : ${t.family}`, detail: t.forNames.join(', '), cost: '20 résine' })
  const discounted = Math.max(0, 3 - done.length)
  bosses
    .filter((b) => !done.includes(b.boss))
    .forEach((b, i) =>
      priorities.push({
        title: `Boss hebdomadaire : ${b.boss}`,
        detail: b.forNames.join(', '),
        cost: i < discounted ? '30 résine' : '60 résine'
      })
    )
  for (const w of weapons.filter((l) => l.openToday))
    priorities.push({ title: `Domaine d’armes : ${w.family}`, detail: w.forNames.join(', '), cost: '20 résine' })

  return (
    <section className="showcase plan" aria-label="Plan du jour">
      <header className="showcase__head">
        <span className="showcase__title">
          Plan du jour <span className="plan-day">· {day === 0 ? 'dimanche, tout est ouvert' : DAY_LABELS[day]}</span>
        </span>
        <button className="ghost-btn ghost-btn--sm" onClick={onClose} aria-label="Fermer le plan du jour">
          ✕
        </button>
      </header>
      <div className="showcase__scroll">
        {teamNames.length === 0 && weaponNames.length === 0 ? (
          <p className="showcase__help">
            Ajoute des persos ou des armes dans « Farmer pour… » : le plan te dira chaque jour quels domaines faire, quels
            boss hebdomadaires il te reste et par quoi commencer ta résine.
          </p>
        ) : (
          <>
            <section className="build-block">
              <header className="build-block__head">
                <span className="eyebrow">Ta résine, dans l’ordre</span>
              </header>
              {priorities.length === 0 ? (
                <p className="showcase__help">
                  Rien d’urgent aujourd’hui pour tes persos : avance l’ascension (boss de monde) ou les artéfacts.
                </p>
              ) : (
                <ol className="plan-priorities">
                  {priorities.map((p, i) => (
                    <li key={p.title}>
                      <span className="plan-priorities__n">{i + 1}</span>
                      <span className="plan-row__text">
                        <span className="plan-row__name">{p.title}</span>
                        <span className="plan-row__note">{p.detail}</span>
                      </span>
                      <span className="plan-cost">{p.cost}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {talents.length > 0 && (
              <section className="build-block">
                <header className="build-block__head">
                  <span className="eyebrow">Domaines d’aptitudes</span>
                </header>
                <ul className="plan-list">
                  {talents.map((l) => (
                    <DomainRow key={l.material.name} line={l} kind="talent" />
                  ))}
                </ul>
              </section>
            )}

            {weapons.length > 0 && (
              <section className="build-block">
                <header className="build-block__head">
                  <span className="eyebrow">Domaines d’armes</span>
                </header>
                <ul className="plan-list">
                  {weapons.map((l) => (
                    <DomainRow key={l.material.name} line={l} kind="weapon" />
                  ))}
                </ul>
              </section>
            )}

            {bosses.length > 0 && (
              <section className="build-block">
                <header className="build-block__head">
                  <span className="eyebrow">Boss hebdomadaires</span>
                  <span className="build-block__hint">
                    {done.length}/3 à prix réduit · remise à zéro lundi 4 h
                  </span>
                </header>
                <ul className="plan-list">
                  {bosses.map((b) => (
                    <li key={b.boss} className={`plan-row${done.includes(b.boss) ? ' is-done' : ''}`}>
                      <label className="plan-check">
                        <input type="checkbox" checked={done.includes(b.boss)} onChange={() => toggleBoss(b.boss)} />
                      </label>
                      <img className="plan-icon" src={materialIconUrl(b.materials[0].id)} alt="" />
                      <span className="plan-row__text">
                        <span className="plan-row__name">{b.boss}</span>
                        <span className="plan-row__note">{b.materials.map((m) => m.name).join(', ')}</span>
                      </span>
                      <Faces names={b.forNames} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </section>
  )
}
