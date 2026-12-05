/**
 * Generador pseudoaleatorio con semilla propio del simulador (R-47, ADR-020).
 *
 * Es un mulberry32: pequeño, determinista y suficiente para datos sintéticos.
 * No usa `Math.random()` ni la hora del reloj, así que el mismo escenario y la
 * misma semilla producen siempre la misma corrida.
 */

export interface GeneradorAzar {
  /** Siguiente número en `[0, 1)`. */
  readonly siguiente: () => number
  /** Entero en `[minimo, maximo]`, ambos incluidos. */
  readonly entero: (minimo: number, maximo: number) => number
  /** Un elemento de la lista, elegido de forma reproducible. */
  readonly elegir: <T>(lista: readonly T[]) => T
}

const MAXIMO_SEMILLA = 0xffff_ffff

/** Crea un generador reproducible a partir de una semilla entera de 0 a 4294967295. */
export function crearAzar(semilla: number): GeneradorAzar {
  if (!Number.isInteger(semilla) || semilla < 0 || semilla > MAXIMO_SEMILLA) {
    throw new RangeError(
      `La semilla debe ser un entero entre 0 y ${MAXIMO_SEMILLA}; recibí ${String(semilla)}.`,
    )
  }

  let estado = semilla >>> 0

  const siguiente = (): number => {
    estado = (estado + 0x6d2b79f5) >>> 0
    let mezcla = estado
    mezcla = Math.imul(mezcla ^ (mezcla >>> 15), mezcla | 1)
    mezcla ^= mezcla + Math.imul(mezcla ^ (mezcla >>> 7), mezcla | 61)
    return ((mezcla ^ (mezcla >>> 14)) >>> 0) / 4294967296
  }

  const entero = (minimo: number, maximo: number): number => {
    if (!Number.isInteger(minimo) || !Number.isInteger(maximo) || maximo < minimo) {
      throw new RangeError(
        `Rango inválido: [${String(minimo)}, ${String(maximo)}]. Deben ser enteros con mínimo ≤ máximo.`,
      )
    }
    return minimo + Math.floor(siguiente() * (maximo - minimo + 1))
  }

  const elegir = <T>(lista: readonly T[]): T => {
    if (lista.length === 0) {
      throw new RangeError('No se puede elegir de una lista vacía.')
    }
    const indice = Math.floor(siguiente() * lista.length)
    const elemento = lista[indice]
    if (elemento === undefined) {
      throw new Error(`El índice ${indice} quedó fuera de la lista.`)
    }
    return elemento
  }

  return { siguiente, entero, elegir }
}
