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

/**
 * Elige `cantidad` índices distintos de `candidatos`, con más probabilidad para
 * los que pesan más (R-78).
 *
 * Existe porque el temperamento no es un sorteo parejo: en una manga el animal
 * bravo es el que se mueve, tapa y se regresa, y un reparto uniforme repartiría
 * las fallas por igual entre bravos y tranquilos. El peso se sortea sin
 * reemplazo, así que el mismo índice no sale dos veces y el resultado se puede
 * repetir con la misma semilla.
 *
 * Un peso menor o igual a cero se trata como una probabilidad mínima, no como
 * «nunca»: la tasa ya decidió cuántas fallas hay y aquí solo se decide a quién.
 */
export function elegirPonderado(
  cantidad: number,
  candidatos: readonly number[],
  peso: (indice: number) => number,
  azar: GeneradorAzar,
): Set<number> {
  const elegidos = new Set<number>()
  if (cantidad <= 0 || candidatos.length === 0) {
    return elegidos
  }

  const restantes = [...candidatos]
  const tope = Math.min(cantidad, restantes.length)

  while (elegidos.size < tope && restantes.length > 0) {
    let total = 0
    for (const indice of restantes) {
      total += Math.max(1e-9, peso(indice))
    }

    let sorteo = azar.siguiente() * total
    let posicion = restantes.length - 1
    for (let i = 0; i < restantes.length; i += 1) {
      const indice = restantes[i]
      if (indice === undefined) {
        continue
      }
      sorteo -= Math.max(1e-9, peso(indice))
      if (sorteo <= 0) {
        posicion = i
        break
      }
    }

    const elegido = restantes[posicion]
    if (elegido === undefined) {
      break
    }
    elegidos.add(elegido)
    restantes.splice(posicion, 1)
  }

  return elegidos
}
