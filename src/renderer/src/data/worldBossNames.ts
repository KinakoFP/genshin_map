/**
 * Exact HoYoLAB label names (French) of the "Ennemis" category children that
 * are real world bosses — i.e. a single fixed overworld spawn, not a common
 * farmable enemy type. Derived from genshin-db's mined ascension/talent
 * material data: every material here is some character's detected boss
 * material (typeText "Matériau d'amélioration de personnage", the one role
 * that isn't a gem/common-material/book), cross-referenced against the live
 * label tree and kept only where the matched "Ennemis" entry has a single
 * spawn point (point_count <= 5). Regenerate the source list via
 * `scripts/gen-character-costs.mjs`; this file itself is curated by hand
 * against that output, same spirit as materialToEnemy.ts.
 */
export const WORLD_BOSS_NAMES: string[] = [
  'Algorithme de semi-intransition matriciaire d\'observation en néo-réseau',
  'Arbre congelé',
  'Arbre enflammé',
  'Arbre foudroyé',
  'Automate de source secrète : Configurateur',
  'Automate de source secrète : Surveillant',
  'Canard à torgnoles',
  'Champieffroi panaché',
  'Croiseur terrestre super-lourd : Forteresse mécanisée',
  'Dragon cataclysmique',
  'Empereur du feu ferreux',
  'Générateur de champ expérimental',
  'Géosaure antique',
  'Harde d\'Élémentosaures abyssaux',
  'Herra de la nuit glaciale',
  'Hippocampe perlé millénaire',
  'Hypostase Anémo',
  'Hypostase Cryo',
  'Hypostase Dendro',
  'Hypostase Géo',
  'Hypostase Hydro',
  'Hypostase Pyro',
  'Hypostase Électro',
  'Lame oni',
  'Loup alpha doré',
  'Lunigecko radieux',
  'Lunillon radieux',
  'Lustrateur inique',
  'Légat golem',
  'Manifestation du tonnerre',
  'Matrice mécanique perpétuelle',
  'Océanide',
  'Papille obombrée',
  'Roi yumkasaure glouton de la montagne',
  'Seigneur chuchoteur de cauchemars des fonds cachés',
  'Serpent des ruines',
  'Spiritoratrice excentrique isolée',
  'Statue de dragon de lave',
  'Suanni solitaire',
  'Suite cryolienne',
  'Tulpa Hydro',
  'Tyran qucusaure de flamme dorée',
  'Veilleur : Veille déchue',
  'Wenut de Setekh',
]
