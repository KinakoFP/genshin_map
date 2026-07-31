import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { CHARACTERS, type CharacterEntry } from '../data/charactersData'
import { CharacterAvatar } from './CharacterAvatar'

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

export function CharacterPicker({
  selected,
  onSelect,
  onClear,
  onOpenCalculator
}: {
  selected: CharacterEntry | null
  onSelect: (character: CharacterEntry) => void
  onClear?: () => void
  onOpenCalculator?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0 })

  // The floating sidebar clips its content with `overflow:hidden` (to keep its
  // rounded corners), so this panel can't be a normal absolutely-positioned
  // child of the trigger — it's portaled to <body> and placed via a measured
  // fixed position instead.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    setPanelPos({ top: rect.bottom + 8, left: rect.left })
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleClick = (e: MouseEvent): void => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  const filtered = CHARACTERS.filter((c) => c.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  return (
    <div className="char-picker">
      <button
        ref={triggerRef}
        className={`char-picker__trigger${selected ? ' char-picker__trigger--filled' : ''}`}
        onClick={() => setOpen((v) => !v)}
        style={selected ? ({ '--element-color': ELEMENT_COLOR[selected.element] ?? '#c9a15c' } as CSSProperties) : undefined}
        title={selected ? undefined : 'Choisir un personnage à farmer'}
      >
        {selected ? (
          <>
            <span className="char-picker__trigger-avatar">
              <CharacterAvatar character={selected} />
            </span>
            <span className="char-picker__trigger-meta">
              <span className="char-picker__trigger-name">{selected.name}</span>
              <span className="char-picker__trigger-element">{selected.element}</span>
            </span>
            {onOpenCalculator && (
              <span
                className="char-picker__trigger-calc"
                role="button"
                title="Calculateur d'ascension et de talents"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenCalculator()
                }}
              >
                <svg viewBox="0 0 16 16" width="13" height="13">
                  <rect x="2" y="1.5" width="12" height="13" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
                  <line x1="2" y1="5" x2="14" y2="5" stroke="currentColor" strokeWidth="1.3" />
                  <circle cx="4.7" cy="7.5" r="0.9" fill="currentColor" />
                  <circle cx="8" cy="7.5" r="0.9" fill="currentColor" />
                  <circle cx="11.3" cy="7.5" r="0.9" fill="currentColor" />
                  <circle cx="4.7" cy="10.5" r="0.9" fill="currentColor" />
                  <circle cx="8" cy="10.5" r="0.9" fill="currentColor" />
                  <circle cx="11.3" cy="10.5" r="0.9" fill="currentColor" />
                </svg>
              </span>
            )}
            {onClear && (
              <span
                className="char-picker__trigger-clear"
                role="button"
                title="Ne plus farmer ce personnage"
                onClick={(e) => {
                  e.stopPropagation()
                  onClear()
                }}
              >
                <svg viewBox="0 0 16 16" width="12" height="12">
                  <path d="M3 3 L13 13 M13 3 L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </span>
            )}
          </>
        ) : (
          <>
            <span className="char-picker__trigger-avatar char-picker__trigger-avatar--empty">
              <svg viewBox="0 0 16 16" width="16" height="16">
                <circle cx="8" cy="5.5" r="2.8" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path
                  d="M2.5 14c0-3 2.5-5 5.5-5s5.5 2 5.5 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="char-picker__trigger-meta">
              <span className="char-picker__trigger-name char-picker__trigger-name--muted">Choisir un personnage</span>
              <span className="char-picker__trigger-element char-picker__trigger-element--muted">FARMER POUR...</span>
            </span>
          </>
        )}
      </button>

      {open &&
        createPortal(
          <div
            className="char-picker__panel"
            ref={panelRef}
            style={{ top: panelPos.top, left: panelPos.left }}
          >
            <input
              autoFocus
              type="text"
              placeholder="Rechercher un personnage..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="char-picker__search"
            />
            <div className="char-picker__grid">
              {filtered.map((c) => (
                <button
                  key={c.name}
                  className={`char-picker__item${selected?.name === c.name ? ' is-selected' : ''}`}
                  style={{ '--element-color': ELEMENT_COLOR[c.element] ?? '#c9a15c' } as CSSProperties}
                  onClick={() => {
                    onSelect(c)
                    setOpen(false)
                    setQuery('')
                  }}
                  title={c.name}
                >
                  <CharacterAvatar character={c} />
                  <span>{c.name}</span>
                </button>
              ))}
              {filtered.length === 0 && <p className="char-picker__empty">Aucun personnage trouvé</p>}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
