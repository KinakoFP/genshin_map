/**
 * A handful of "areas" from get_area_pageLabel aren't regions within the main
 * Teyvat map — they're entirely separate maps (their own tiles, own origin),
 * siblings of the Teyvat overview under HoYoLAB's map tree. Selecting one of
 * these must switch the whole map dataset rather than pan/zoom the current
 * one. Verified against /v1/map/list's all_map_list.
 *
 * Montagne sacrée ancienne (36), Temple de l'espace (37) and Lune de givre
 * (40) used to have no usable tile data at all via HoYoLAB's API and were
 * excluded here. They're back: HoYoLAB's real tile source turned out to be
 * `detail_v2` (a proper multi-zoom pyramid), not the legacy `detail.slices`
 * blob we were reading — see MapTilePyramid in shared/mapTypes.ts. All three
 * have a working pyramid now, same as Natlan/Nod-Krai on the main map.
 */
export const SUBMAP_ID_BY_AREA_NAME: Record<string, number> = {
  Enkanomiya: 7,
  'Mines souterraines du Gouffre': 9,
  "Mer d'antan": 34,
  'Montagne sacrée ancienne': 36,
  "Temple de l'espace": 37,
  'Lune de givre': 40
}
