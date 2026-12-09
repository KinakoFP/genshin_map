/**
 * Floor tabs, shown only when the currently checked categories actually have
 * points spread across more than one floor of some structure (see App.tsx's
 * `visibleFloors`). Picking a floor filters MarkerLayer down to that floor
 * (plus surface points, which are never ambiguous).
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
    <div className="floor-select" role="tablist" aria-label="Étages">
      <button
        role="tab"
        aria-selected={selected === null}
        className={`floor-select__tab${selected === null ? ' is-active' : ''}`}
        onClick={() => onSelect(null)}
      >
        Tous
      </button>
      {floors.map((floor) => (
        <button
          key={floor}
          role="tab"
          aria-selected={selected === floor}
          className={`floor-select__tab${selected === floor ? ' is-active' : ''}`}
          onClick={() => onSelect(floor)}
        >
          Étage {floor}
        </button>
      ))}
    </div>
  )
}
