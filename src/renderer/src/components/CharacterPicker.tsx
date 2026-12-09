import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { CHARACTERS, type CharacterEntry } from '../data/charactersData'
import { useCharacterDataVersion } from '../data/characterStore'
import { CharacterAvatar } from './CharacterAvatar'
import { ELEMENTS, elementColor } from '../lib/elements'

export function CharacterPicker({
  selected,
  onSelect,
  onClear
}: {
  selected: CharacterEntry | null
  onSelect: (character: CharacterEntry) => void
  onClear?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [element, setElement] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0 })

  // The sidebar clips its content (rounded corners), so the panel is portaled
  // to <body> and placed next to the sidebar via a measured fixed position.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const sidebar = triggerRef.current.closest('.sidebar')?.getBoundingClientRect()
    setPanelPos({ top: rect.top, left: (sidebar?.right ?? rect.right) + 12 })
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleClick = (e: MouseEvent): void => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  useCharacterDataVersion()
  const q = query.trim().toLocaleLowerCase()
  const filtered = CHARACTERS.filter(
    (c) => c.name.toLocaleLowerCase().includes(q) && (element === null || c.element === element)
  )

  return (
    <div className="char-picker">
      <button
        ref={triggerRef}
        className={`char-picker__trigger${selected ? ' is-filled' : ''}${open ? ' is-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        style={selected ? ({ '--element-color': elementColor(selected.element) } as CSSProperties) : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        {selected ? (
          <>
            <span className="char-picker__avatar">
              <CharacterAvatar character={selected} />
            </span>
            <span className="char-picker__meta">
              <span className="char-picker__name">{selected.name}</span>
              <span className="char-picker__sub">{selected.element}</span>
            </span>
          </>
        ) : (
          <>
            <span className="char-picker__avatar char-picker__avatar--empty">
              <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
                <circle cx="9" cy="6" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <path d="M3 16c.8-3.2 3.2-4.8 6-4.8s5.2 1.6 6 4.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </span>
            <span className="char-picker__meta">
              <span className="char-picker__name">Choisir un personnage</span>
              <span className="char-picker__sub">Afficher où farmer ses matériaux</span>
            </span>
          </>
        )}
        <svg viewBox="0 0 12 12" width="12" height="12" className="char-picker__caret" aria-hidden="true">
          <path d="M4.5 3 L7.5 6 L4.5 9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      {selected && onClear && (
        <button className="icon-btn char-picker__clear" onClick={onClear} title="Ne plus farmer ce personnage" aria-label="Quitter le personnage">
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      )}

      {open &&
        createPortal(
          <div className="char-picker__panel" ref={panelRef} role="dialog" aria-label="Choisir un personnage" style={{ top: panelPos.top, left: panelPos.left }}>
            <label className="field">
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
              />
            </label>
            <div className="chip-row">
              <button className={`chip${element === null ? ' is-active' : ''}`} onClick={() => setElement(null)}>
                Tous
              </button>
              {ELEMENTS.map((el) => (
                <button
                  key={el}
                  className={`chip chip--element${element === el ? ' is-active' : ''}`}
                  style={{ '--element-color': elementColor(el) } as CSSProperties}
                  onClick={() => setElement(element === el ? null : el)}
                >
                  {el}
                </button>
              ))}
            </div>
            <div className="char-picker__grid">
              {filtered.map((c) => (
                <button
                  key={c.name}
                  className={`char-picker__item${selected?.name === c.name ? ' is-selected' : ''}`}
                  style={{ '--element-color': elementColor(c.element) } as CSSProperties}
                  onClick={() => {
                    onSelect(c)
                    setOpen(false)
                    setQuery('')
                  }}
                  title={c.name}
                >
                  <span className="avatar-tile">
                    <CharacterAvatar character={c} />
                  </span>
                  <span className="char-picker__item-name">{c.name}</span>
                </button>
              ))}
              {filtered.length === 0 && <p className="empty-note">Aucun personnage trouvé</p>}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
