import { useState, type CSSProperties } from 'react'
import { useFloatingPanel } from '../hooks/useFloatingPanel'
import { createPortal } from 'react-dom'
import { CHARACTERS, type CharacterEntry } from '../data/charactersData'
import { useCharacterDataVersion } from '../data/characterStore'
import { CharacterAvatar } from './CharacterAvatar'
import { ELEMENTS, elementColor } from '../lib/elements'
import { ElementIcon } from './ElementIcon'
import { WEAPON_TYPES } from '../lib/weaponTypes'

/**
 * Character grid in a floating panel next to the sidebar. Two triggers:
 * - `row`: the "Farmer pour des personnages" line in explore mode; picking
 *   one starts the team and closes the panel.
 * - `add`: the "+" at the end of the team strip; the panel stays open so
 *   several characters can be toggled in or out of the team in a row.
 */
export function CharacterPicker({
  variant,
  selectedNames,
  onToggle
}: {
  variant: 'row' | 'add'
  selectedNames: string[]
  onToggle: (character: CharacterEntry) => void
}) {
  const { open, setOpen, triggerRef, panelRef, pos: panelPos } = useFloatingPanel()
  const [query, setQuery] = useState('')
  const [element, setElement] = useState<string | null>(null)
  const [weaponType, setWeaponType] = useState<string | null>(null)

  useCharacterDataVersion()
  const q = query.trim().toLocaleLowerCase()
  const filtered = CHARACTERS.filter(
    (c) =>
      c.name.toLocaleLowerCase().includes(q) &&
      (element === null || c.element === element) &&
      (weaponType === null || c.weaponType === weaponType)
  )
  const multi = variant === 'add'

  return (
    <div className={`char-picker char-picker--${variant}`}>
      {variant === 'row' ? (
        <button
          ref={triggerRef}
          className={`char-row${open ? ' is-open' : ''}`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
        >
          <span className="char-row__plus" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="12" height="12">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </span>
          <span className="char-row__label">
            <span className="char-row__eyebrow">Farmer pour</span>
            des personnages
          </span>
          <svg viewBox="0 0 12 12" width="12" height="12" className="char-row__caret" aria-hidden="true">
            <path d="M4.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      ) : (
        <button
          ref={triggerRef}
          className={`team__add${open ? ' is-open' : ''}`}
          onClick={() => setOpen((v) => !v)}
          title="Ajouter ou retirer des personnages"
          aria-label="Ajouter ou retirer des personnages"
          aria-expanded={open}
          aria-haspopup="dialog"
        >
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      )}

      {open &&
        createPortal(
          <div
            className="char-picker__panel"
            ref={panelRef}
            role="dialog"
            aria-label="Choisir des personnages"
            style={{ top: panelPos.top, left: panelPos.left }}
          >
            <label className="line-field">
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M11 11 L14.5 14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <input
                autoFocus
                type="text"
                placeholder={`Chercher parmi ${CHARACTERS.length} personnages`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Enter picks the first match.
                  if (e.key !== 'Enter' || filtered.length === 0) return
                  onToggle(filtered[0])
                  setQuery('')
                  if (!multi) setOpen(false)
                }}
              />
            </label>
            <div className="text-tabs text-tabs--wrap">
              <button className={`text-tab${element === null ? ' is-active' : ''}`} onClick={() => setElement(null)}>
                Tous
              </button>
              {ELEMENTS.map((el) => (
                <button
                  key={el}
                  className={`text-tab text-tab--element${element === el ? ' is-active' : ''}`}
                  style={{ '--element-color': elementColor(el) } as CSSProperties}
                  onClick={() => setElement(element === el ? null : el)}
                >
                  <ElementIcon element={el} size={12} />
                  {el}
                </button>
              ))}
            </div>
            <div className="weapon-picker__rarity" role="group" aria-label="Type d'arme">
              {WEAPON_TYPES.map((t) => (
                <button
                  key={t.type}
                  className={`region-chip${weaponType === t.type ? ' is-on' : ''}`}
                  aria-pressed={weaponType === t.type}
                  onClick={() => setWeaponType(weaponType === t.type ? null : t.type)}
                  title={t.type}
                >
                  {t.short}
                </button>
              ))}
            </div>
            <div className="char-picker__grid">
              {filtered.map((c) => {
                const isSelected = selectedNames.includes(c.name)
                return (
                  <button
                    key={c.name}
                    className={`char-picker__item${isSelected ? ' is-selected' : ''}`}
                    style={{ '--element-color': elementColor(c.element) } as CSSProperties}
                    aria-pressed={multi ? isSelected : undefined}
                    onClick={() => {
                      onToggle(c)
                      if (!multi) {
                        setOpen(false)
                        setQuery('')
                      }
                    }}
                    title={c.name}
                  >
                    <span className="avatar-tile">
                      <CharacterAvatar character={c} />
                      {isSelected && (
                        <span className="avatar-tile__check" aria-hidden="true">
                          <svg viewBox="0 0 10 10" width="8" height="8">
                            <path
                              d="M2 5.2l2 2 4-4.4"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                      )}
                    </span>
                    <span className="char-picker__item-name">{c.name}</span>
                  </button>
                )
              })}
              {filtered.length === 0 && <p className="empty-note">Aucun personnage trouvé</p>}
            </div>
            {multi && (
              <div className="char-picker__foot">
                <span>
                  {selectedNames.length} personnage{selectedNames.length > 1 ? 's' : ''} dans l’équipe
                </span>
                <button className="link-btn" onClick={() => setOpen(false)}>
                  Terminé
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  )
}
