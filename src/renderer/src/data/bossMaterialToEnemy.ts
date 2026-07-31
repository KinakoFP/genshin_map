/**
 * Maps a character's ascension/talent boss material (identified by
 * genshin-db typeText "Matériau d'amélioration de personnage") to the exact
 * HoYoLAB "Ennemis" label name of the world boss that drops it. Covers only
 * the world bosses that are actually reachable as overworld map points —
 * weekly/story bosses (Tartaglia, Azhdaha, Signora, Dottore, Arlecchino,
 * Scaramouche, Stormterror...) are accessed through domain menus, not a
 * physical map pin, so they have no matching entry here and are intentionally
 * left out rather than guessed. See scripts/gen-character-costs.mjs.
 */
export const BOSS_MATERIAL_TO_ENEMY: Record<string, string> = {
  'Accumulateur d\'air de source secrète': 'Automate de source secrète : Surveillant',
  'Anneau de sombreur éternelle': 'Lustrateur inique',
  'Bec crochu majestueux': 'Champieffroi panaché',
  'Calibre perpétuel': 'Dragon cataclysmique',
  'Corne fontemarine': 'Hippocampe perlé millénaire',
  'Corne radieuse': 'Herra de la nuit glaciale',
  'Croc runique': 'Serpent des ruines',
  'Cœur d\'eau pure': 'Océanide',
  'Cœur perpétuel': 'Matrice mécanique perpétuelle',
  'Duramen de glace': 'Arbre congelé',
  'Eau n\'ayant pas transcendé': 'Tulpa Hydro',
  'Engrenage artificié de rechange : Coppelia': 'Suite cryolienne',
  'Engrenage artificié de rechange : Coppelius': 'Suite cryolienne',
  'Fausse nageoire de l\'héritier du dragon': 'Harde d\'Élémentosaures abyssaux',
  'Flamboigrenade surmûre': 'Roi yumkasaure glouton de la montagne',
  'Fleur cristalline': 'Hypostase Cryo',
  'Fragment d\'une mélodie dorée': 'Légat golem',
  'Fruit du tonnerre': 'Arbre foudroyé',
  'Graine d\'ouragan': 'Hypostase Anémo',
  'Graine de feu': 'Arbre enflammé',
  'Jade juvénile': 'Géosaure antique',
  'Liane d\'oblitération': 'Hypostase Dendro',
  'Marque de bénédiction liante': 'Tyran qucusaure de flamme dorée',
  'Moule d\'estampage kuuvahkique de précision': 'Canard à torgnoles',
  'Mécanisme oni': 'Lame oni',
  'Noyau inerte de statue': 'Statue de dragon de lave',
  'Noyau kuuvahkique militaire de type cyclique': 'Croiseur terrestre super-lourd : Forteresse mécanisée',
  'Noyau source aux motifs dorés secrets': 'Automate de source secrète : Configurateur',
  'Perle brûlante': 'Hypostase Pyro',
  'Perles tempestives': 'Manifestation du tonnerre',
  'Pilier de basalte': 'Hypostase Géo',
  'Plume de veilleur déchu': 'Veilleur : Veille déchue',
  'Plume-écaille luminifère': 'Lunillon radieux',
  'Prisme d\'éclair': 'Hypostase Électro',
  'Pseudo-étamines': 'Wenut de Setekh',
  'Queue coupée prismatique': 'Lunigecko radieux',
  'Regard enchevêtrant': 'Papille obombrée',
  'Reste flétri de l\'aile du cauchemar': 'Seigneur chuchoteur de cauchemars des fonds cachés',
  'Rosée du rejet': 'Hypostase Hydro',
  'Régalia de faille': 'Loup alpha doré',
  'Résolution de l\'empereur': 'Empereur du feu ferreux',
  'Talisman d\'une terre mystérieuse': 'Spiritoratrice excentrique isolée',
  'Tétraèdre de lumière': 'Algorithme de semi-intransition matriciaire d\'observation en néo-réseau',
  '« Appareil Tourbillon »': 'Générateur de champ expérimental',
  'Écaille nuageuse': 'Suanni solitaire',
}
