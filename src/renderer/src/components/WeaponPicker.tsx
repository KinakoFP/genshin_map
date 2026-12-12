import { useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { WeaponEntry } from '../../../shared/characterTypes'
import { SIGNATURE_WEAPONS, WEAPONS, useCharacterDataVersion } from '../data/characterStore'
import { useFloatingPanel } from '../hooks/useFloatingPanel'
import { usePersistentState } from '../hooks/usePersistentState'
import { WEAPON_TYPES } from '../lib/weaponTypes'

const RARITIES = [5, 4, 3] as const

function WeaponTile({ weapon }: { weapon: WeaponEntry }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="weapon-tile" style={{ '--rarity-color': `var(--rarity-${weapon.rarity})` } as CSSProperties}>
      {weapon.icon && !failed ? (
        <img src={weapon.icon} alt="" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <span className="weapon-tile__initial">{weapon.name.charAt(0)}</span>
      )}
    </span>
  )
}

/**
 * Weapon grid in a floating panel, like the character picker, filtered by
 * weapon type and rarity. Two triggers:
 * - `row`: "Farmer pour une arme" in explore mode; picking one starts
 *   farming for it and closes the panel.
 * - `add`: "Ajouter une arme" in the weapon panel; stays open so several
 *   weapons can be toggled in a row.
 */
export function WeaponPicker({
  variant,
  selectedNames,
  onToggle
}: {
  variant: 'row' | 'add'
  selectedNames: string[]
  onToggle: (weapon: WeaponEntry) => void
}) {
  const { open, setOpen, triggerRef, panelRef, pos } = useFloatingPanel()
  const [query, setQuery] = useState('')
  // Remembered: one usually looks for the same kind of weapon again.
  const [type, setType] = usePersistentState<string | null>('weaponPickerType', null)
  const [rarity, setRarity] = usePersistentState<number | null>('weaponPickerRarity', null)

  useCharacterDataVersion()
  const q = query.trim().toLocaleLowerCase()
  const filtered = WEAPONS.filter(
    (w) =>
      w.name.toLocaleLowerCase().includes(q) &&
      (type === null || w.type === type) &&
      (rarity === null || w.rarity === rarity)
  )
  const multi = variant === 'add'
  // Weapon -> the characters it is the signature weapon of.
  const owners = new Map<string, string[]>()
  for (const [character, weapon] of Object.entries(SIGNATURE_WEAPONS)) {
    owners.set(weapon, [...(owners.get(weapon) ?? []), character])
  }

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
            une arme
          </span>
          <svg viewBox="0 0 12 12" width="12" height="12" className="char-row__caret" aria-hidden="true">
            <path d="M4.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      ) : (
        <button
          ref={triggerRef}
          className={`weapon-panel__add${open ? ' is-open' : ''}`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
        >
          <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
            <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          Ajouter une arme
        </button>
      )}

      {open &&
        createPortal(
          <div
            className="char-picker__panel weapon-picker"
            ref={panelRef}
            role="dialog"
            aria-label="Choisir des armes"
            style={{ top: pos.top, left: pos.left }}
          >
            <label className="line-field">
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M11 11 L14.5 14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <input
                autoFocus
                type="text"
                placeholder={`Chercher parmi ${WEAPONS.length} armes`}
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
              <button className={`text-tab${type === null ? ' is-active' : ''}`} onClick={() => setType(null)}>
                Toutes
              </button>
              {WEAPON_TYPES.map((t) => (
                <button
                  key={t.type}
                  className={`text-tab${type === t.type ? ' is-active' : ''}`}
                  onClick={() => setType(type === t.type ? null : t.type)}
                  title={t.type}
                >
                  {t.short}
                </button>
              ))}
            </div>
            <div className="weapon-picker__rarity" role="group" aria-label="Rareté">
              {RARITIES.map((r) => (
                <button
                  key={r}
                  className={`region-chip${rarity === r ? ' is-on' : ''}`}
                  aria-pressed={rarity === r}
                  onClick={() => setRarity(rarity === r ? null : r)}
                >
                  {r}★
                </button>
              ))}
            </div>
            <div className="char-picker__grid">
              {filtered.map((w) => {
                const isSelected = selectedNames.includes(w.name)
                return (
                  <button
                    key={w.name}
                    className={`char-picker__item${isSelected ? ' is-selected' : ''}`}
                    aria-pressed={multi ? isSelected : undefined}
                    onClick={() => {
                      onToggle(w)
                      if (!multi) {
                        setOpen(false)
                        setQuery('')
                      }
                    }}
                    title={`${w.name} · ${w.rarity}★ · ${w.type ?? ''}${
                      owners.has(w.name) ? ` · signature de ${owners.get(w.name)!.join(', ')}` : ''
                    }`}
                  >
                    <span className="avatar-tile weapon-picker__tile">
                      <WeaponTile weapon={w} />
                      {owners.has(w.name) && (
                        <span className="weapon-picker__sig" aria-hidden="true">
                          ★
                        </span>
                      )}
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
                    <span className="char-picker__item-name">{w.name}</span>
                  </button>
                )
              })}
              {filtered.length === 0 && (
                <p className="empty-note">
                  {WEAPONS.length === 0 ? 'Chargement des armes…' : 'Aucune arme trouvée'}
                </p>
              )}
            </div>
            {multi && (
              <div className="char-picker__foot">
                <span>
                  {selectedNames.length} arme{selectedNames.length > 1 ? 's' : ''} à farmer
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
