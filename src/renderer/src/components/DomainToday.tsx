import { useMemo, useState, type CSSProperties } from 'react'
import { CHARACTERS, type CharacterEntry } from '../data/charactersData'
import { useCharacterDataVersion } from '../data/characterStore'
import { CharacterAvatar } from './CharacterAvatar'
import { getCharactersFarmableToday, getTodayLabel } from '../lib/domainToday'
import { elementColor } from '../lib/elements'

/** One row of avatars, the last slot being the "+N" expander. */
const PREVIEW_COUNT = 5

/**
 * Sidebar footer: every character whose talent-book domain is open today
 * (real-world weekday, see lib/domainToday.ts). Clicking one loads their farm
 * list, same as picking them from CharacterPicker.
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
    <section className={`domain-today${expanded ? ' is-expanded' : ''}`} aria-label="Domaines du jour">
      <div className="domain-today__header">
        <span>Domaines du jour · {dayIndex === 0 ? 'tous ouverts' : getTodayLabel(now)}</span>
        {expanded ? (
          <button className="link-btn" onClick={() => setExpanded(false)}>
            Réduire
          </button>
        ) : (
          <span>{farmable.length} personnages</span>
        )}
      </div>
      <div className="domain-today__grid">
        {visible.map((character) => (
          <button
            key={character.name}
            className={`avatar-tile${selectedCharacter?.name === character.name ? ' is-selected' : ''}`}
            style={{ '--element-color': elementColor(character.element) } as CSSProperties}
            onClick={() => onSelectCharacter(character)}
            title={character.name}
            aria-label={character.name}
          >
            <CharacterAvatar character={character} />
          </button>
        ))}
        {!showAll && (
          <button className="avatar-tile avatar-tile--more" onClick={() => setExpanded(true)} title="Voir tous les personnages du jour">
            +{hiddenCount}
          </button>
        )}
      </div>
    </section>
  )
}
