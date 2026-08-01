/**
 * Floating floor-tab strip, shown only when the currently checked categories
 * actually have points spread across more than one floor of some structure
 * (see App.tsx's `visibleFloors`) — e.g. a multi-level domain full of
 * material/weapon chests that used to all render stacked on top of each
 * other, distinguished only by a small corner-badge number. Picking a floor
 * here filters MarkerLayer down to just that floor (plus surface points,
 * which are never ambiguous) instead of showing every floor at once.
 */
export function FloorSelector({
  floors,
  selected,
  onSelect
}: {
  floors: number[]
  selected: number | null
  onSelect: (floor: number | null) => void
}) {
  if (floors.length === 0) return null

  return (
    <div className="floor-select">
      <div className="floor-select__panel">
        <button
          className={`floor-select__tab${selected === null ? ' is-active' : ''}`}
          onClick={() => onSelect(null)}
        >
          Tous les étages
        </button>
        {floors.map((floor) => (
          <button
            key={floor}
            className={`floor-select__tab${selected === floor ? ' is-active' : ''}`}
            onClick={() => onSelect(floor)}
          >
            Étage {floor}
          </button>
        ))}
      </div>
    </div>
  )
}
