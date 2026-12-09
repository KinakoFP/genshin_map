import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { CHARACTERS, type CharacterEntry } from '../data/charactersData'
import { useCharacterDataVersion } from '../data/characterStore'
import { CharacterAvatar } from './CharacterAvatar'
import { ELEMENTS, elementColor } from '../lib/elements'

export function CharacterPicker({
  selected,
  onSelect
}: {
  selected: CharacterEntry | null
  onSelect: (character: CharacterEntry) => void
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

  const toggleOpen = (): void => setOpen((v) => !v)

  return (
    <div className="char-picker">
      {selected ? (
        <div
          className="char-head"
          style={
            {
              '--element-color': elementColor(selected.element)
            } as CSSProperties
          }
        >
          <span className="char-head__avatar">
            <CharacterAvatar character={selected} />
          </span>
          <span className="char-head__meta">
            <span className="char-head__name">{selected.name}</span>
            <span className="char-head__sub">
              <span className="char-head__dot" />
              {selected.element}
              {selected.rarity ? ` · ${selected.rarity} étoiles` : ''}
            </span>
          </span>
          <button
            ref={triggerRef}
            className="ghost-btn ghost-btn--outlined"
            onClick={toggleOpen}
            title="Changer de personnage"
            aria-label="Changer de personnage"
            aria-expanded={open}
            aria-haspopup="dialog"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path
                d="M3 5.5h10l-2.5-2.5M13 10.5H3l2.5 2.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      ) : (
        <button
          ref={triggerRef}
          className={`char-row${open ? ' is-open' : ''}`}
          onClick={toggleOpen}
          aria-expanded={open}
          aria-haspopup="dialog"
        >
          <span className="char-row__plus" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="12" height="12">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </span>
          <span className="char-row__label">Farmer pour un personnage</span>
          <svg viewBox="0 0 12 12" width="12" height="12" className="char-row__caret" aria-hidden="true">
            <path d="M4.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      )}

      {open &&
        createPortal(
          <div
            className="char-picker__panel"
            ref={panelRef}
            role="dialog"
            aria-label="Choisir un personnage"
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
                  {el}
                </button>
              ))}
            </div>
            <div className="char-picker__grid">
              {filtered.map((c) => (
                <button
                  key={c.name}
                  className={`char-picker__item${selected?.name === c.name ? ' is-selected' : ''}`}
                  style={
                    {
                      '--element-color': elementColor(c.element)
                    } as CSSProperties
                  }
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
