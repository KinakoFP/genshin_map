export const ELEMENT_COLOR: Record<string, string> = {
  Pyro: '#ef7a4b',
  Hydro: '#4cc2f1',
  Anémo: '#7ddcc0',
  Électro: '#c186e8',
  Dendro: '#a8c93a',
  Cryo: '#9fdcf0',
  Géo: '#e8c04c',
  Aucun: '#9a9186'
}

export const ELEMENTS = ['Pyro', 'Hydro', 'Anémo', 'Électro', 'Dendro', 'Cryo', 'Géo'] as const

export function elementColor(element: string): string {
  return ELEMENT_COLOR[element] ?? '#c5ced7'
}
