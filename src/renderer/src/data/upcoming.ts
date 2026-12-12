/**
 * Characters still to come, for the "Préfarm" tab: filled in by hand when a
 * character is announced (no public source lists them with their materials
 * before release).
 *
 * For each material only its id is needed: the app finds its name, rarity
 * and type in the data of the characters and weapons already out, then
 * whether it can already be farmed. Ids are the game's item ids, the same
 * as in genshin-db or Project Amber (gi.yatta.moe/fr/archive/material, the
 * number in a material's page address), e.g. 101274 for Pli-de-cristal.
 *
 * Quantities default to a full build (level 1 → 90, three talents 1 → 10);
 * give `count` to override one.
 *
 * Example:
 *
 *   {
 *     name: 'Nouveau personnage',
 *     icon: 'https://gi.yatta.moe/assets/UI/UI_AvatarIcon_Xxx.png',
 *     element: 'Électro',
 *     rarity: 5,
 *     weaponType: 'Catalyseur',
 *     release: '2027-01-14',
 *     materials: [101274, 112149, 112150, 112151, { id: 113081, count: 46 }, 104365, 104366, 104367]
 *   }
 */
export interface UpcomingCharacter {
  name: string
  /**
   * Portrait: a URL, or an image dropped in src/renderer/public/upcoming/
   * and given as '/upcoming/<file>.png' (bundled, works offline).
   */
  icon: string
  /** As in the app: Pyro, Hydro, Anémo, Électro, Dendro, Cryo, Géo. */
  element: string
  rarity: 4 | 5
  weaponType?: string
  /** Release date, YYYY-MM-DD. */
  release?: string
  /** Material ids, or { id, count } to set the quantity. */
  materials: (number | { id: number; count: number })[]
}

export const UPCOMING_CHARACTERS: UpcomingCharacter[] = [
  // Version 7.3. Weekly boss drop for talents: from the new 7.3 weekly boss,
  // not known yet.
  {
    name: 'Anastasya',
    icon: '/upcoming/anastasya.png',
    element: 'Cryo',
    rarity: 5,
    weaponType: 'Arc',
    release: '2026-12-16',
    materials: [
      104161, // Éclat de jade shivada
      104162,
      104163,
      104164,
      113093, // Ancre de stabilité brisée (Lieur des flots)
      101273, // Armoise nivéole
      112149, // Noyau chimérique…
      112150,
      112151,
      104365, // Enseignements de la Charité…
      104366,
      104367,
      104319 // Couronne de sagesse
    ]
  }
]
