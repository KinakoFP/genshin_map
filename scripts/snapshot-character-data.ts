// Refreshes the offline snapshot bundled with the app
// (src/renderer/src/data/characterData.json), used only until the app's first
// successful fetch. Same fetcher as the app itself, so nothing here is curated
// by hand. Run with: npm run snapshot:characters
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fetchCharacterData } from '../src/main/characterFetch'

const out = resolve(__dirname, '../src/renderer/src/data/characterData.json')

fetchCharacterData().then((data) => {
  writeFileSync(out, JSON.stringify(data, null, 1) + '\n')
  console.log(
    `${data.characters.length} personnages, ${Object.keys(data.materialSources).length} matériaux, ` +
      `${Object.keys(data.talentBookDays).length} livres d'aptitude → ${out}`
  )
})
