/**
 * Maps a character's "common ascension material" family (identified by its
 * lowest-tier name, e.g. "Bave de Blob") to the map's enemy category name that
 * drops it. Curated by hand against the HoYoLAB label tree — only entries
 * we're confident about are listed; anything else is intentionally left out
 * rather than guessed (see conversation: talent books/boss materials are
 * skipped entirely for the same reason, since domains aren't split by name
 * on this map).
 */
export const MATERIAL_FAMILY_TO_ENEMY: Record<string, string> = {
  'Bave de Blob': 'Blob',
  'Garde-main ancien': 'Nobushi',
  'Insigne de nouvelle recrue': 'Tirailleur Fatui',
  'Parchemin divinatoire': "Mage de l'Abîme",
  'Nectar de Fleur mensongère': 'Fleur mensongère',
  'Spores de Fongus': 'Fongus',
  'Perle transocéanique': 'Aberrant fontemarin',
  'Masque endommagé': 'Brutocollinus',
  'Pointe de flèche robuste': 'Tireur Brutocollinus',
  'Insigne des Pilleurs': 'Pilleur de trésors',
  'Croc juvénile': 'Sauriens natlanois',
  'Engrenage de maillage': 'Méka horlogoïde',
  'Satin rouge délavé': 'Érémites',
  'Sifflet en bois de sentinelle': 'Guerriers tribaux sauroformes',
  'Coquille spectrale': 'Spectre'
}
