export type DomainDayGroup = 'mon_thu' | 'tue_fri' | 'wed_sat'

/**
 * Which weekday pair each talent-book family's domain is open on — every
 * domain is additionally open on Sundays, for every family (see
 * lib/domainToday.ts). One nation contributes exactly 3 families, one per
 * day-pair; keyed by the family name as it appears in characterCosts.json's
 * "Enseignement de la/du/l'/des <X>" material name, with that prefix
 * stripped (see getTalentBookFamily() in lib/domainToday.ts).
 *
 * Curated by hand against the live in-game schedule (verified 2026-08-01) —
 * this is real game-mechanics data, not something derivable from HoYoLAB's
 * map API, so it needs updating by hand if a future nation adds domains.
 */
export const TALENT_BOOK_DAY_GROUP: Record<string, DomainDayGroup> = {
  // Mondstadt (Ballad's French name is "Poésie", not a literal translation)
  Liberté: 'mon_thu',
  Résistance: 'tue_fri',
  Poésie: 'wed_sat',
  // Liyue
  Prospérité: 'mon_thu',
  Diligence: 'tue_fri',
  Or: 'wed_sat',
  // Inazuma
  Éphémère: 'mon_thu',
  Élégance: 'tue_fri',
  Lumière: 'wed_sat',
  // Sumeru
  Admonestation: 'mon_thu',
  Ingénuité: 'tue_fri',
  Usage: 'wed_sat',
  // Fontaine
  Équité: 'mon_thu',
  Justice: 'tue_fri',
  Ordre: 'wed_sat',
  // Natlan (Blazing Ruins: Contention / Kindling / Conflict)
  Compétition: 'mon_thu',
  'Petit bois': 'tue_fri',
  Conflit: 'wed_sat',
  // Nod-Krai (Lightless Capital: Moonlight / Elysium / Vagrancy)
  Lune: 'mon_thu',
  Élysium: 'tue_fri',
  Errance: 'wed_sat'
}
