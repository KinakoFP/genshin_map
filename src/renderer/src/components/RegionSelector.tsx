import type { AreaLabel } from '../../../shared/mapTypes'
import { SUBMAP_ID_BY_AREA_NAME } from '../data/subMaps'

export function RegionSelector({
  areas,
  onSelectRegion,
  onSwitchMap,
  isOnSubmap,
  onReturnToTeyvat
}: {
  areas: AreaLabel[]
  onSelectRegion: (area: AreaLabel) => void
  onSwitchMap: (mapId: number) => void
  isOnSubmap: boolean
  onReturnToTeyvat: () => void
}) {
  return (
    <div className="region-select">
      <svg viewBox="0 0 16 16" width="14" height="14">
        <path
          d="M8 1.5c-2.6 0-4.7 2-4.7 4.6C3.3 9.5 8 14.5 8 14.5s4.7-5 4.7-8.4C12.7 3.5 10.6 1.5 8 1.5Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <circle cx="8" cy="6.1" r="1.6" fill="currentColor" />
      </svg>
      <select
        defaultValue=""
        onChange={(e) => {
          if (e.target.value === '__teyvat__') {
            onReturnToTeyvat()
          } else {
            const area = areas.find((a) => String(a.id) === e.target.value)
            if (area) {
              const submapId = SUBMAP_ID_BY_AREA_NAME[area.name]
              if (submapId) onSwitchMap(submapId)
              else onSelectRegion(area)
            }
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
            {SUBMAP_ID_BY_AREA_NAME[area.name] ? `${area.name} ↗` : area.name}
          </option>
        ))}
      </select>
    </div>
  )
}
