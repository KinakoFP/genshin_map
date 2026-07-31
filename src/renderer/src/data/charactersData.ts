import raw from './characters.json'

export interface CharacterEntry {
  name: string
  element: string
  rarity: number
  icon: string
  specialty: string | null
  commonFamilyKey: string | null
}

export const CHARACTERS = raw as CharacterEntry[]
