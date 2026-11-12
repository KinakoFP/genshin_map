import { useMemo, useState, type CSSProperties } from 'react'
import { CHARACTERS, type CharacterEntry } from '../data/charactersData'
import { useCharacterDataVersion } from '../data/characterStore'
import { CharacterAvatar } from './CharacterAvatar'
import { getCharactersFarmableToday, getTodayLabel } from '../lib/domainToday'

const ELEMENT_COLOR: Record<string, string> = {
  Pyro: '#ef7a4b',
  Hydro: '#4cc2f1',
  Anémo: '#7ddcc0',
  Électro: '#c186e8',
  Dendro: '#a8c93a',
  Cryo: '#9fdcf0',
  Géo: '#e8c04c',
  Aucun: '#9a9186'
}

// 4 columns × 2 rows, minus the "+N" tile itself — a handful of large,
// clearly-readable tiles rather than dozens of tiny dots, matching how
// HoYoLAB's own "recommended characters" panel presents this same idea.
const COLUMNS = 4
const PREVIEW_COUNT = COLUMNS * 2 - 1

/**
 * Featured strip, above the category tree: every character whose talent-book
 * domain is actually open today (real-world weekday — talent domains follow
 * a fixed Mon/Thu, Tue/Fri, Wed/Sat rotation, all open on Sundays — see
 * lib/domainToday.ts), so the player can see at a glance who's worth
 * farming right now instead of checking a wiki. Clicking a character loads
 * their farm list, same as picking them from CharacterPicker.
 */
export function DomainToday({
  selectedCharacter,
  onSelectCharacter
}: {
  selectedCharacter: CharacterEntry | null
  onSelectCharacter: (character: CharacterEntry) => void
}) {
  const dataVersion = useCharacterDataVersion()
  const now = new Date()
  const dayIndex = now.getDay()
  const farmable = useMemo(() => getCharactersFarmableToday(CHARACTERS, now), [dayIndex, dataVersion])
  const [expanded, setExpanded] = useState(false)

  if (farmable.length === 0) return null

  const showAll = expanded || farmable.length <= PREVIEW_COUNT + 1
  const visible = showAll ? farmable : farmable.slice(0, PREVIEW_COUNT)
  const hiddenCount = farmable.length - visible.length

  return (
    <div className="domain-today">
      <div className="domain-today__header">
        <svg viewBox="0 0 16 16" width="12" height="12" className="domain-today__icon">
          <rect x="2" y="2.5" width="12" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <line x1="2" y1="6" x2="14" y2="6" stroke="currentColor" strokeWidth="1.3" />
          <line x1="5" y1="1.3" x2="5" y2="3.7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          <line x1="11" y1="1.3" x2="11" y2="3.7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        <span className="domain-today__title">Domaines du jour</span>
        <span className="domain-today__day">{dayIndex === 0 ? 'tous ouverts' : getTodayLabel(now)}</span>
      </div>
      <div className="domain-today__grid">
        {visible.map((character) => (
          <button
            key={character.name}
            className={`domain-today__item${selectedCharacter?.name === character.name ? ' is-selected' : ''}`}
            style={{ '--element-color': ELEMENT_COLOR[character.element] ?? '#c9a15c' } as CSSProperties}
            onClick={() => onSelectCharacter(character)}
            title={character.name}
          >
            <span className="domain-today__avatar">
              <CharacterAvatar character={character} />
            </span>
            <span className="domain-today__name">{character.name}</span>
          </button>
        ))}
        {!showAll && (
          <button className="domain-today__item domain-today__item--more" onClick={() => setExpanded(true)}>
            <span className="domain-today__avatar domain-today__avatar--more">+{hiddenCount}</span>
            <span className="domain-today__name">Plus</span>
          </button>
        )}
      </div>
    </div>
  )
}
