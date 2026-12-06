import { fraccion } from './determinista.ts'

/**
 * El pelaje de cada vaca de la vista (R-73).
 *
 * En un rancho de verdad el hato no es de un solo color: hay prietas, coloradas,
 * bayas y castañas. Aquí cada animal recibe un pelaje **a partir de su id y de
 * nada más**, así que el mismo animal se ve igual siempre, en esta corrida y en
 * la que se genere mañana, y al recargar la página.
 *
 * El pelaje es presentación, no verdad del rancho: la verdad sintética no
 * registra de qué color es el animal, y esta vista no lo inventa como un dato.
 * Es el mismo trato que el metro exacto de una vaca dentro de su potrero.
 */

/** Un pelaje del hato, con el nombre que se usaría en el corral. */
export interface Pelaje {
  readonly nombre: string
  readonly color: number
}

/**
 * Los pelajes que se ven en un rancho de México.
 *
 * Son colores planos porque el modelo de Quaternius trae una sola piel: pintar
 * el animal de un color y no de otro es lo que hace que el hato no se vea como
 * un desfile de copias, sin necesidad de texturas por animal.
 */
export const PELAJES: readonly Pelaje[] = [
  { nombre: 'prieto', color: 0x332c27 },
  { nombre: 'colorado', color: 0x9c4a2c },
  { nombre: 'bayo', color: 0xbf8f58 },
  { nombre: 'castaño', color: 0x6f4a2f },
  { nombre: 'overo claro', color: 0xd8c3a1 },
  { nombre: 'colorado oscuro', color: 0x7b3a22 },
  { nombre: 'gris', color: 0x8b8681 },
] as const

/** El pelaje de un animal: depende solo de su id. */
export function pelajeDeVaca(animalId: string): Pelaje {
  const indice = Math.floor(fraccion(`${animalId}:pelo`) * PELAJES.length)
  return PELAJES[Math.min(PELAJES.length - 1, Math.max(0, indice))] ?? PELAJES[0]!
}

/** El color del pelaje de un animal, en hexadecimal. */
export function colorDeVaca(animalId: string): number {
  return pelajeDeVaca(animalId).color
}
