import type { AreaLabel } from '../../../shared/mapTypes'

/**
 * HoYoLAB's area list is global: fetching it for any map_id returns every
 * Teyvat nation *and* every sub-map jump point (Enkanomiya, the Chasm
 * depths...), each tagged with the map_id its bounds actually belong to.
 * So this list is always complete, on any map, and a single onSelectRegion
 * handler (see App.tsx) can tell from area.map_id whether picking it means
 * flying within the current map or switching to a different one first —
 * covering Teyvat→sub-map, sub-map→Teyvat, and sub-map→sub-map alike.
 */
export function RegionSelector({
  areas,
  currentMapId,
  onSelectRegion,
  isOnSubmap,
  onReturnToTeyvat
}: {
  areas: AreaLabel[]
  currentMapId: number
  onSelectRegion: (area: AreaLabel) => void
  isOnSubmap: boolean
  onReturnToTeyvat: () => void
}) {
  return (
    <label className="region-select">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
        <path
          d="M8 1.5c-2.6 0-4.7 2-4.7 4.6C3.3 9.5 8 14.5 8 14.5s4.7-5 4.7-8.4C12.7 3.5 10.6 1.5 8 1.5Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <circle cx="8" cy="6.1" r="1.6" fill="currentColor" />
      </svg>
      <select
        aria-label="Aller à une région"
        defaultValue=""
        onChange={(e) => {
          const value = e.target.value
          if (value === '__teyvat__') {
            onReturnToTeyvat()
          } else {
            const area = areas.find((a) => String(a.id) === value)
            if (area) onSelectRegion(area)
          }
          e.target.value = ''
        }}
      >
        <option value="" disabled>
          Aller à…
        </option>
        {isOnSubmap && <option value="__teyvat__">◄ Retour à Teyvat</option>}
        {areas.map((area) => (
          <option key={area.id} value={area.id}>
            {area.map_id !== currentMapId ? `${area.name} ↗` : area.name}
          </option>
        ))}
      </select>
    </label>
  )
}
