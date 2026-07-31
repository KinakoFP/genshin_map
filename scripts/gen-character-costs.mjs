// One-off dev script: generates src/renderer/src/data/characterCosts.json from
// genshin-db (mined game data), matching the French material names already
// used by characters.json / the HoYoLAB map. Not run at app runtime — rerun
// by hand (`node scripts/gen-character-costs.mjs`) when new characters are
// added to characters.json or genshin-db publishes an update.
//
// Also writes a report (gen-character-costs-report.json, gitignored, local
// only) listing each character's detected "boss material" names + their
// genshin-db `sources` text, for manually curating
// src/renderer/src/data/bossMaterialToEnemy.ts and worldBossNames.ts against.
import gdb from 'genshin-db'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(__dirname, '../src/renderer/src/data')

const characters = JSON.parse(readFileSync(path.join(dataDir, 'characters.json'), 'utf8'))

const FR = gdb.Language.French

const materialMetaCache = new Map()
/** rarity + typeText for a material, cached — typeText drives cost-list grouping
 *  in the UI (see categorizeCost in lib/characterCost.ts), rarity drives the
 *  colored icon frame (the same 1-5★ convention the game itself uses). */
function materialMeta(name) {
  if (materialMetaCache.has(name)) return materialMetaCache.get(name)
  const m = gdb.materials(name, { matchCategories: true, queryLanguages: [FR], resultLanguage: FR })
  const meta = { rarity: m?.rarity ?? null, typeText: m?.typeText ?? null }
  materialMetaCache.set(name, meta)
  return meta
}
function materialTypeText(name) {
  return materialMeta(name).typeText
}

// genshin-db's `typeText` cleanly distinguishes material roles — much more
// reliable than guessing from name patterns or which phase a name first
// appears in (which is ambiguous: a talent book's top tier and a character's
// own common-material top tier both also happen to be "constant from lvl7 on").
// - Ascension gem: "Matériau d'élévation de personnage"
// - Common material (shared by ascension + weapon enhancement): "...et d'arme"
// - Talent book: "Matériau d'aptitude de personnage"
// - Real boss/unique material: "Matériau d'amélioration de personnage" (exactly, no "et d'arme")
function detectBossMaterial(phases, excludeNames) {
  const allNames = new Set()
  for (const p of phases) for (const m of p) allNames.add(m.name)
  for (const name of allNames) {
    if (excludeNames.has(name)) continue
    if (materialTypeText(name) === "Matériau d'amélioration de personnage") return name
  }
  return null
}

// Mora is a currency, not a `materials()` entry — genshin-db has no lookup for
// it, so its meta is hardcoded rather than resolved like every other item.
const MORA_META = { rarity: null, typeText: 'Monnaie' }

function withMeta(entries) {
  return entries.map((m) => ({ ...m, ...(m.name === 'Mora' ? MORA_META : materialMeta(m.name)) }))
}

const results = {}
const report = []

// The Traveler's talent kit depends on which of 7 elements the player has
// unlocked, which this app doesn't track at all (their `element` in
// characters.json is "Aucun") — genshin-db has no single "Aether"/"Lumine"
// talent record for the same reason. Ascension is unaffected (identical
// across elements), so we keep that and just leave talent costs unavailable.
const TRAVELER_NAMES = new Set(['Aether', 'Lumine'])

for (const char of characters) {
  const entry = { name: char.name, ascension: null, talent: null, error: null }
  const opts = { matchCategories: true, verboseCategories: true, queryLanguages: [FR], resultLanguage: FR }
  try {
    const c = gdb.characters(char.name, opts)
    if (!c || !c.costs) throw new Error('no character/costs data')
    const ascension = [1, 2, 3, 4, 5, 6].map((n) =>
      withMeta(c.costs[`ascend${n}`].map((m) => ({ id: m.id, name: m.name, count: m.count })))
    )
    entry.ascension = ascension

    const known = new Set(['Mora', char.specialty].filter(Boolean))
    const ascBoss = detectBossMaterial(ascension, known)
    let talentBoss = null

    if (!TRAVELER_NAMES.has(char.name)) {
      const t = gdb.talents(char.name, opts)
      if (!t || !t.costs) throw new Error('no talent data')
      const talent = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) =>
        withMeta(t.costs[`lvl${n}`].map((m) => ({ id: m.id, name: m.name, count: m.count })))
      )
      entry.talent = talent
      talentBoss = detectBossMaterial(talent, new Set(['Mora', 'Couronne de perspicacité', 'Crown of Insight']))
    }

    report.push({
      name: char.name,
      ascensionBossMaterial: ascBoss,
      talentBossMaterial: talentBoss,
      ascensionBossSources: ascBoss ? gdb.materials(ascBoss, { matchCategories: true, queryLanguages: [FR], resultLanguage: FR })?.sources : null,
      talentBossSources: talentBoss ? gdb.materials(talentBoss, { matchCategories: true, queryLanguages: [FR], resultLanguage: FR })?.sources : null,
      talentDataUnavailable: TRAVELER_NAMES.has(char.name) || undefined
    })
  } catch (err) {
    entry.error = String(err.message || err)
    report.push({ name: char.name, error: entry.error })
  }
  results[char.name] = entry
}

writeFileSync(path.join(dataDir, 'characterCosts.json'), JSON.stringify(results, null, 2))
writeFileSync(path.join(__dirname, 'gen-character-costs-report.json'), JSON.stringify(report, null, 2))

const failed = report.filter((r) => r.error)
const noBoss = report.filter((r) => !r.error && (!r.ascensionBossMaterial || !r.talentBossMaterial))
console.log(`Done. ${characters.length} characters, ${failed.length} failed, ${noBoss.length} missing a detected boss material.`)
if (failed.length) console.log('Failed:', failed.map((f) => f.name).join(', '))
