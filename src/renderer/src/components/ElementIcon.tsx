/**
 * The seven elements as small line symbols (drawn here, not the game's art):
 * a flame, a drop, a swirl, a bolt, a leaf, a snowflake, a cut stone.
 * French names (« Électro ») or the game's (« Electric ») both work.
 */
const GAME: Record<string, string> = {
  Fire: 'Pyro',
  Water: 'Hydro',
  Wind: 'Anémo',
  Electric: 'Électro',
  Grass: 'Dendro',
  Ice: 'Cryo',
  Rock: 'Géo'
}

const PATHS: Record<string, string> = {
  Pyro: 'M12 3c1 3.2 4.6 5.4 4.6 9.6A4.6 4.6 0 0 1 12 17.2a4.6 4.6 0 0 1-4.6-4.6c0-2 1-3.2 2-4.2.1 1.6.8 2.6 1.8 3 0-3 .3-5.6.8-8.4zM12 21v-1.6',
  Hydro: 'M12 3.2c2.8 3.6 5.6 6.8 5.6 10.2a5.6 5.6 0 0 1-11.2 0C6.4 10 9.2 6.8 12 3.2zM9.6 14.2a2.6 2.6 0 0 0 2.4 2.4',
  Anémo: 'M4 9h9.5a2.6 2.6 0 1 0-2.6-2.6M4 13h13a2.8 2.8 0 1 1-2.8 2.8M4 17h5',
  Électro: 'M13.4 3 6.8 13h5l-1.2 8 6.6-10h-5z',
  Dendro: 'M5 19c0-8 5-13.4 14-14 0 9-5.4 14-14 14zM5 19l8-8',
  Cryo: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M10 4.6l2 2 2-2M10 19.4l2-2 2 2',
  Géo: 'M12 3 19 8.5 16.4 19H7.6L5 8.5zM5 8.5h14M12 3l-3 5.5L12 19l3-10.5z'
}

export function ElementIcon({ element, size = 14 }: { element: string; size?: number }) {
  const key = GAME[element] ?? element
  const d = PATHS[key]
  if (!d) return null
  return (
    <svg
      className="el-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}
