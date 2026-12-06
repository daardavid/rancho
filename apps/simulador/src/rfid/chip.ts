/**
 * El número de arete electrónico de un animal (R-62).
 *
 * Un arete electrónico ISO 11784 es un número de quince dígitos: tres del país
 * —484 para México— y doce del número nacional. Aquí se sintetiza a partir del
 * id del animal, no de su arete SINIIGA: el laboratorio necesita un número
 * estable y reproducible, y **la relación entre el chip y el arete SINIIGA es
 * pregunta abierta** (`OQ-ID-001`); este archivo no la inventa.
 *
 * No usa `Math.random()`: el mismo id da siempre el mismo número. El hash es
 * una mezcla de dos FNV-1a de 32 bits; con doce dígitos las colisiones son
 * improbables para un hato de miles de cabezas, y en el peor caso dos animales
 * compartirían chip, que es justo lo que el emparejador tiene que marcar.
 */

/** El código de país de México en un arete electrónico. */
export const PAIS_DE_MEXICO = '484'

/** Los doce dígitos del número nacional, sin el país. */
export const DIGITOS_NACIONALES = 12

/**
 * El espacio entre país y número es opcional en la línea del bastón, así que
 * hay dos formas del mismo número. El lector entiende las dos.
 */
export function lineaDelChip(chip: string, conEspacio: boolean): string {
  if (!/^\d{15}$/.test(chip)) {
    throw new RangeError(`«${chip}» no es un número de chip de quince dígitos.`)
  }
  if (!conEspacio) {
    return chip
  }
  return `${chip.slice(0, 3)} ${chip.slice(3)}`
}

/** FNV-1a de 32 bits con la base que se le dé. */
function fnv1a(texto: string, base: number): number {
  let hash = base >>> 0
  for (let indice = 0; indice < texto.length; indice += 1) {
    hash ^= texto.charCodeAt(indice)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

/**
 * El chip sintético de un animal, estable para su id.
 *
 * Dos mezclas independientes dan 64 bits; el número nacional son los últimos
 * doce dígitos de ese valor. Un id vacío no tiene chip: es un error de quien
 * llama, no un animal sin chip.
 */
export function chipDeAnimal(animalId: string): string {
  if (animalId.length === 0) {
    throw new RangeError('Un animal sin id no tiene chip.')
  }

  const alto = BigInt(fnv1a(animalId, 0x811c9dc5))
  const bajo = BigInt(fnv1a(`rancho#${animalId}#chip`, 0x1000193))
  const semilla = (alto << 32n) | bajo
  const nacional = (semilla % 10n ** 12n).toString().padStart(DIGITOS_NACIONALES, '0')

  return `${PAIS_DE_MEXICO}${nacional}`
}
