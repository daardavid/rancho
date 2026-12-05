/**
 * Azar determinista de la vista 3D (R-51).
 *
 * La vista no puede usar `Math.random()`: el mismo escenario y la misma verdad
 * tienen que dibujarse siempre igual ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 * Aquí solo se derivan números estables a partir de un texto: dónde se para una
 * vaca dentro de su potrero, de qué color se pinta y en qué orden se reparten
 * las filas. Nada de esto es verdad del rancho; es presentación.
 */

/** Hash FNV-1a de 32 bits: mismo texto, mismo número, en cualquier equipo. */
export function hash(texto: string): number {
  let valor = 0x811c9dc5
  for (let i = 0; i < texto.length; i += 1) {
    valor ^= texto.charCodeAt(i)
    valor = Math.imul(valor, 0x01000193)
  }
  return valor >>> 0
}

/** Número estable en `[0, 1)` a partir de una clave de texto. */
export function fraccion(clave: string): number {
  return hash(clave) / 4294967296
}

/** Número estable en `[minimo, maximo]` a partir de una clave de texto. */
export function fraccionEntre(clave: string, minimo: number, maximo: number): number {
  return minimo + fraccion(clave) * (maximo - minimo)
}

/** Elemento estable de una lista no vacía. */
export function elegir<T>(lista: readonly T[], clave: string): T {
  const elemento = lista[hash(clave) % lista.length]
  if (elemento === undefined) {
    throw new RangeError('No se puede elegir de una lista vacía.')
  }
  return elemento
}
