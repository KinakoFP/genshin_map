import { useEffect, type CSSProperties } from 'react'
import { usePersistentState, writePersisted } from '../hooks/usePersistentState'
import { ACCENTS, APPEARANCE_KEY, applyAppearance, DEFAULT_APPEARANCE, type Appearance } from '../lib/appearance'

/** « Apparence », in the tool rail: theme, accent colour and the opening screen. */
export function AppearanceSettings() {
  const [look, setLook] = usePersistentState<Appearance>(APPEARANCE_KEY, DEFAULT_APPEARANCE)
  const value = { ...DEFAULT_APPEARANCE, ...look }
  useEffect(() => {
    applyAppearance(value)
    // At once, so other windows follow without waiting.
    writePersisted(APPEARANCE_KEY, value)
  }, [value.theme, value.accent, value.splash])
  const set = (patch: Partial<Appearance>): void => setLook((cur) => ({ ...DEFAULT_APPEARANCE, ...cur, ...patch }))
  return (
    <div className="look">
      <span className="rail__popover-head">Apparence</span>
      <div className="look__themes" role="radiogroup" aria-label="Thème">
        {(
          [
            ['night', 'Nuit'],
            ['starry', 'Nuit étoilée'],
            ['parchment', 'Parchemin']
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            role="radio"
            aria-checked={value.theme === id}
            className={`look__theme look__theme--${id}${value.theme === id ? ' is-on' : ''}`}
            onClick={() => set({ theme: id })}
          >
            <span aria-hidden="true" />
            {name}
          </button>
        ))}
      </div>
      <span className="look__label">Couleur</span>
      <div className="look__swatches" role="radiogroup" aria-label="Couleur d’accent">
        {ACCENTS.map((a) => (
          <button
            key={a.id}
            role="radio"
            aria-checked={value.accent === a.id}
            aria-label={a.name}
            title={a.name}
            className={value.accent === a.id ? 'is-on' : ''}
            style={{ '--swatch': a.color } as CSSProperties}
            onClick={() => set({ accent: a.id })}
          />
        ))}
      </div>
      <label className="pad-settings__toggle look__toggle">
        <input type="checkbox" checked={value.splash} onChange={(e) => set({ splash: e.target.checked })} />
        Écran d’ouverture
      </label>
    </div>
  )
}
