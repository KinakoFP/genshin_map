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
/**
 * A material: its id (full-build quantity), { id, count } to set the
 * quantity, or { name, count } for one not in the game yet (no id known):
 * shown as not farmable for now.
 */
export type UpcomingMaterial = number | { id: number; count: number; name?: string } | { name: string; count: number }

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
  /** Game version it arrives with (e.g. '7.3'): the Préfarm list groups by it. */
  version?: string
  /** Release date, YYYY-MM-DD. */
  release?: string
  materials: UpcomingMaterial[]
  /**
   * Signature weapon, if announced: its materials need a count (level 1 →
   * 90 quantities differ per weapon rarity).
   */
  weapon?: {
    name: string
    /** Picture, same rules as the portrait ('/upcoming/<file>.png' or a URL). */
    icon?: string
    materials: UpcomingMaterial[]
  }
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
    version: '7.3',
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
    ],
    weapon: {
      name: 'Silverdawn',
      icon: '/upcoming/silverdawn.png',
      materials: [
        { id: 114093, count: 5 }, // The Frost Emperor's… (Scars of Cursed Obsession)
        { id: 114094, count: 14 },
        { id: 114095, count: 14 },
        { id: 114096, count: 6 },
        { id: 112158, count: 23 }, // Snowborn…
        { id: 112159, count: 27 },
        { id: 112160, count: 41 },
        { id: 112146, count: 15 }, // Ethereal…
        { id: 112147, count: 23 },
        { id: 112148, count: 27 }
      ]
    }
  },
  // Version 7.3. Ascension boss drop: from the new Chimeric Shellspinner
  // boss, not known yet.
  {
    name: 'Danica',
    icon: '/upcoming/danica.png',
    element: 'Électro',
    rarity: 5,
    weaponType: 'Épée à deux mains',
    version: '7.3',
    release: '2026-12-16',
    materials: [
      104141, // Éclat d'améthyste vajrada
      104142,
      104143,
      104144,
      101276, // Floc-d'herbe
      112146, // Paillette éthérée…
      112147,
      112148,
      113088, // Branche flétrie et tordue (Il Dottore)
      104371, // Enseignements de la Gloire…
      104372,
      104373,
      104319 // Couronne de sagesse
    ],
    weapon: {
      name: 'Torrents of Spring',
      icon: '/upcoming/torrents-of-spring.png',
      materials: [
        { id: 114085, count: 5 }, // … of the Pale Star Army (Scars of Cursed Obsession)
        { id: 114086, count: 14 },
        { id: 114087, count: 14 },
        { id: 114088, count: 6 },
        { id: 112152, count: 23 }, // Accreted…
        { id: 112153, count: 27 },
        { id: 112154, count: 41 },
        { id: 112149, count: 15 }, // Chimeric…
        { id: 112150, count: 23 },
        { id: 112151, count: 27 }
      ]
    }
  },
  // Version 7.4 (pre-release data). Release date expected six weeks after 7.3.
  {
    name: 'Pingmo',
    icon: '/upcoming/pingmo.png',
    element: 'Hydro',
    rarity: 5,
    weaponType: "Arme d'hast",
    version: '7.4',
    release: '2027-01-27',
    materials: [
      104121, // Éclat de lazurite varunada…
      104122,
      104123,
      104124,
      100030, // Lys verni
      { name: "Ravager's Broken Horn", count: 46 }, // new 7.4 world boss
      112011, // Pointe de flèche robuste…
      112012,
      112013,
      104313, // Enseignements de l'Application…
      104314,
      104315,
      { name: "Effulgent Illusion's Essence", count: 18 }, // new 7.4 weekly boss
      104319 // Couronne de sagesse
    ],
    weapon: {
      // Official name not announced yet.
      name: 'Arme signature de Pingmo',
      icon: '/upcoming/pingmo-weapon.png',
      materials: [
        { id: 114013, count: 5 }, // … de Guyun (Palais caché de la formule de Lianshan)
        { id: 114014, count: 14 },
        { id: 114015, count: 14 },
        { id: 114016, count: 6 },
        { name: 'Blood-Blighted Carapace', count: 23 }, // new 7.4 enemies
        { name: 'Blood-Blighted Armored Tail', count: 27 },
        { name: 'Blood-Blighted Void Core', count: 41 },
        { id: 112035, count: 15 }, // Insignes des Pilleurs de trésors…
        { id: 112036, count: 23 },
        { id: 112037, count: 27 }
      ]
    }
  }
]
