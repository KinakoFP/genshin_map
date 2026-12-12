import type { CSSProperties } from 'react'
import type { CharacterEntry } from '../data/charactersData'
import { CharacterAvatar } from './CharacterAvatar'
import { CharacterPicker } from './CharacterPicker'
import { elementColor } from '../lib/elements'

/** `null` = the whole team ("Tous"), otherwise one member's name. */
export type TeamFocus = string | null

/**
 * Character-mode header: the team as a strip of avatars (click one to edit
 * its levels, "Tous" for the summed list, × to drop it, + to add more), then
 * the name of whoever is in focus.
 */
export function TeamBar({
  team,
  weaponCount = 0,
  focus,
  onFocus,
  onToggleMember
}: {
  team: CharacterEntry[]
  /** Weapons farmed on their own: they count in the "Tous" total. */
  weaponCount?: number
  focus: TeamFocus
  onFocus: (focus: TeamFocus) => void
  onToggleMember: (character: CharacterEntry) => void
}) {
  const focused = team.find((c) => c.name === focus) ?? null
  const showAll = team.length + (weaponCount > 0 ? 1 : 0) > 1

  return (
    <div className="team">
      <div className="team__strip" role="tablist" aria-label="Personnages à farmer">
        {showAll && (
          <button
            role="tab"
            aria-selected={focused === null}
            className={`team__all${focused === null ? ' is-active' : ''}`}
            onClick={() => onFocus(null)}
            title="Matériaux de toute l’équipe"
          >
            Tous
          </button>
        )}
        {team.map((c) => {
          const active = focused?.name === c.name
          return (
            <span
              key={c.name}
              className={`team__member${active ? ' is-active' : ''}`}
              style={{ '--element-color': elementColor(c.element) } as CSSProperties}
            >
              <button
                role="tab"
                aria-selected={active}
                className="team__avatar"
                onClick={() => onFocus(c.name)}
                title={c.name}
                aria-label={c.name}
              >
                <CharacterAvatar character={c} />
              </button>
              <button
                className="team__remove"
                onClick={() => onToggleMember(c)}
                title={`Retirer ${c.name}`}
                aria-label={`Retirer ${c.name}`}
              >
                <svg viewBox="0 0 10 10" width="7" height="7" aria-hidden="true">
                  <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </span>
          )
        })}
        <CharacterPicker variant="add" selectedNames={team.map((c) => c.name)} onToggle={onToggleMember} />
      </div>

      {focused ? (
        <div className="team__title" style={{ '--element-color': elementColor(focused.element) } as CSSProperties}>
          <span className="team__name">{focused.name}</span>
          <span className="team__sub">
            <span className="team__dot" />
            {focused.element}
            {focused.rarity ? ` · ${focused.rarity} étoiles` : ''}
          </span>
        </div>
      ) : (
        <div className="team__title">
          <span className="team__name">{team.length === 0 ? 'Armes' : 'Équipe'}</span>
          <span className="team__sub">{teamSummary(team.length, weaponCount)}</span>
        </div>
      )}
    </div>
  )
}

/** "3 personnages · 1 arme", or a hint when only weapons are farmed. */
function teamSummary(characters: number, weapons: number): string {
  const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`
  if (characters === 0) return `${plural(weapons, 'arme')} à farmer · ajoutez des personnages avec +`
  if (weapons === 0) return `${plural(characters, 'personnage')} · niveaux de chacun`
  return `${plural(characters, 'personnage')} · ${plural(weapons, 'arme')}`
}
