import type { MapEntry } from '../hooks/useAllMapsData'

/** HoYoLAB names maps "Carte interactive de Teyvat": keep only the place. */
export function shortMapName(name: string): string {
  return name.replace(/^carte interactive (de la |de l'|des |du |de |d')/i, '').trim() || name
}

/**
 * Switch between Teyvat and its sub-maps (Enkanomiya, the Chasm, the
 * Frostmoon…). The list comes from HoYoLAB's map catalogue, so new maps show
 * up on their own (see useAllMapsData). Native select under a styled label:
 * - `title`: the big serif map name heading the explore panel;
 * - `inline`: a small "Carte · Teyvat" line, used in character mode.
 */
export function MapSwitcher({
  maps,
  currentMapId,
  currentName,
  onSelectMap,
  variant
}: {
  maps: MapEntry[]
  currentMapId: number
  /** Name of the map on screen, shown even before the catalogue has loaded. */
  currentName: string
  onSelectMap: (mapId: number) => void
  variant: 'title' | 'inline'
}) {
  const options = maps.some((m) => m.id === currentMapId) ? maps : [{ id: currentMapId, name: currentName }, ...maps]
  const label = shortMapName(currentName)
  const caret = (
    <svg
      viewBox="0 0 12 12"
      width={variant === 'title' ? 14 : 10}
      height={variant === 'title' ? 14 : 10}
      className="map-switch__caret"
      aria-hidden="true"
    >
      <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
  return (
    <label className={`map-switch map-switch--${variant}`} title="Changer de carte">
      {variant === 'title' ? (
        <h1 className="sidebar__title map-switch__name">
          {label}
          {options.length > 1 && caret}
        </h1>
      ) : (
        <>
          <span className="map-switch__prefix">Carte</span>
          <span className="map-switch__name">{label}</span>
          {options.length > 1 && caret}
        </>
      )}
      {options.length > 1 && (
        <select
          aria-label="Changer de carte"
          value={currentMapId}
          onChange={(e) => onSelectMap(Number(e.target.value))}
        >
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {shortMapName(m.name)}
            </option>
          ))}
        </select>
      )}
    </label>
  )
}
