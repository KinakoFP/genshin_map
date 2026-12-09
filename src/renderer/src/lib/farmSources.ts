import type { MapLabelNode } from '../../../shared/mapTypes'
import { CHARACTERS, CHARACTER_COSTS, ENGLISH_NAMES, MATERIAL_SOURCES } from '../data/characterStore'

// Links a material to the map's enemy that drops it, with no hand-written
// table: genshin-db lists each material's sources ("Butin de Patrouilleur
// terrestre (Niv.30+)"), and HoYoLAB's "Ennemis" labels use the same French
// names, give or take plurals, accents, quotes and spacing
// ("Patrouilleurs terrestres", "Automate de source secrète : Surveillant").

/** Character boss material — genshin-db typeText, as in lib/characterCost.ts. */
const BOSS_MATERIAL_TYPE = "Matériau d'amélioration de personnage"
const ENEMY_ROOT_NAME = 'Ennemis'
const SPECIALTY_ROOT_NAME = 'Produits régionaux'
const LOOT_PREFIX = /^Butin (?:de la |de l'|des |du |de |d')(.+)$/

/** Lowercase, no accents/punctuation/"(Niv.30+)", each word singularized. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w.length > 3 && /[sx]$/.test(w) ? w.slice(0, -1) : w))
    .join(' ')
}

/** Normalized name → enemy label, for every label under the "Ennemis" category
 *  (and under any category derived from it, like the synthetic "Boss de monde"). */
export function buildEnemyIndex(labelTree: MapLabelNode[], extraRootIds: number[] = []): Map<string, MapLabelNode> {
  const index = new Map<string, MapLabelNode>()
  const visit = (nodes: MapLabelNode[]): void => {
    for (const node of nodes) {
      const key = normalizeName(node.name)
      if (!index.has(key)) index.set(key, node)
      visit(node.children)
    }
  }
  const findRoots = (nodes: MapLabelNode[]): void => {
    for (const node of nodes) {
      if (node.name === ENEMY_ROOT_NAME || extraRootIds.includes(node.id)) visit(node.children)
      else findRoots(node.children)
    }
  }
  findRoots(labelTree)
  return index
}

/** The enemy label that drops this material, if it's on the map. */
export function findEnemyForMaterial(materialName: string, index: Map<string, MapLabelNode>): MapLabelNode | null {
  for (const source of MATERIAL_SOURCES[materialName] ?? []) {
    const match = LOOT_PREFIX.exec(source)
    const node = match ? index.get(normalizeName(match[1])) : undefined
    if (node) return node
  }
  return null
}

/**
 * World bosses = enemies that drop some character's ascension boss material.
 * HoYoLAB lumps them in with regular enemies; this tells them apart without a
 * hand-maintained list, so a new nation's bosses get split out automatically.
 */
export function getWorldBossNames(labelTree: MapLabelNode[]): Set<string> {
  const index = buildEnemyIndex(labelTree)
  const names = new Set<string>()
  const seen = new Set<string>()
  for (const character of CHARACTERS) {
    for (const phase of CHARACTER_COSTS[character.name]?.ascension ?? []) {
      for (const material of phase) {
        if (material.typeText !== BOSS_MATERIAL_TYPE || seen.has(material.name)) continue
        seen.add(material.name)
        const node = findEnemyForMaterial(material.name, index)
        if (node) names.add(node.name)
      }
    }
  }
  return names
}

/**
 * The map label for a local specialty. HoYoLAB and genshin-db sometimes
 * translate the same item differently in French ("Fruit de Tenkumo" vs
 * "Fruit d'Amakumo", "Qingxin" vs "Fleur de Qingxin") but agree in English,
 * so: French name (normalized), then English name, then a French name that
 * contains the other.
 */
export function findSpecialtyNode(specialty: string, labelTree: MapLabelNode[]): MapLabelNode | null {
  const root = labelTree.find((n) => n.name === SPECIALTY_ROOT_NAME)
  const candidates = root ? root.children : []
  const fr = normalizeName(specialty)
  const en = ENGLISH_NAMES[specialty] ? normalizeName(ENGLISH_NAMES[specialty]) : null
  return (
    candidates.find((n) => normalizeName(n.name) === fr) ??
    (en ? candidates.find((n) => n.name_en && normalizeName(n.name_en) === en) : undefined) ??
    candidates.find((n) => {
      const label = normalizeName(n.name)
      return label.length > 3 && (fr.split(' ').includes(label) || label.split(' ').includes(fr))
    }) ??
    null
  )
}
