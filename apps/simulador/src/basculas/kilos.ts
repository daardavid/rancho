/**
 * Gramos enteros, graduación y texto, para el laboratorio de básculas (R-54).
 *
 * El peso de verdad vive en gramos enteros (`BigInt`), igual que en el motor y
 * que en `numeric(12,3)`: nunca en un `number` de JavaScript. El indicador
 * emulado redondea a su graduación en gramos enteros y arma el texto que un
 * aparato mandaría por el cable; el lector vuelve a leer ese texto a gramos
 * solo para comparar lecturas, nunca para guardar un peso.
 */

const PATRON_DE_KILOS = /^(\d+)(?:\.(\d{1,3}))?$/
const GRAMOS_POR_KILO = 1000n

/**
 * Graduaciones que un indicador puede mostrar con tres decimales de kilo como
 * máximo: kilos enteros, medios, quintos, décimas, veintésimas, centésimas,
 * dos gramos y un gramo. Una graduación de 3 g no tiene texto exacto en
 * milésimas de kilo, y por eso no está.
 */
export const GRADUACIONES_VALIDAS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const
/**
 * Lee un texto de kilos (`"352.4"`, `"352.400"`) como gramos enteros.
 * Acepta el texto tal como lo escribe una persona o un perfil de prueba; no
 * acepta signos, comas ni notación científica, porque eso no es un peso.
 */
export function gramosDeKilosTexto(texto: string): bigint {
  const partes = PATRON_DE_KILOS.exec(texto.trim())
  if (partes === null) {
    throw new RangeError(`«${texto}» no son kilos con punto decimal, por ejemplo 352.4`)
  }

  const enteros = partes[1] ?? '0'
  const decimales = (partes[2] ?? '').padEnd(3, '0')
  return BigInt(enteros) * GRAMOS_POR_KILO + BigInt(decimales)
}

/**
 * Decimales de kilo que muestra un indicador con esa graduación: 1000 g son
 * kilos enteros, 500 g son décimas, 50 g son centésimas y 5 g son milésimas.
 *
 * Un indicador con graduación de 200 g no puede mostrar `352.200`; muestra
 * `352.2`, porque en gramos su celda vale 200 y el texto sale de ahí, no de
 * una tabla de apariencias.
 */
export function decimalesDeGraduacion(gramos: number): number {
  if (!Number.isInteger(gramos) || gramos < 1 || gramos > 1000) {
    throw new RangeError(`La graduación tiene que ser un entero de 1 a 1000 g; recibí ${gramos}`)
  }
  if (gramos >= 1000) {
    return 0
  }
  if (gramos >= 100) {
    return 1
  }
  if (gramos >= 10) {
    return 2
  }
  return 3
}

/** Si esa graduación se puede escribir en milésimas de kilo sin resto. */
export function esGraduacionMostrable(gramos: number): boolean {
  return Number.isInteger(gramos) && gramos >= 1 && 1000 % gramos === 0
}

/**
 * El texto que manda un indicador con esa graduación: `352500` gramos con
 * graduación de 500 g son `"352.5"`, no `"352.500"`. Un aparato muestra tantos
 * decimales como admite su graduación y ni uno más.
 */
export function textoDeGramos(gramos: bigint, decimales: number): string {
  if (gramos < 0n) {
    throw new RangeError('Los gramos no pueden ser negativos')
  }
  if (!Number.isInteger(decimales) || decimales < 0 || decimales > 3) {
    throw new RangeError('Los decimales de un indicador van de 0 a 3')
  }

  const enteros = gramos / GRAMOS_POR_KILO
  if (decimales === 0) {
    return enteros.toString()
  }

  const resto = (gramos % GRAMOS_POR_KILO).toString().padStart(3, '0').slice(0, decimales)
  return `${enteros}.${resto}`
}

/** Redondea a la graduación del indicador (hacia arriba en la mitad). */
export function redondearAGraduacion(gramos: bigint, graduacionGramos: number): bigint {
  const graduacion = BigInt(graduacionGramos)
  if (graduacion <= 0n) {
    throw new RangeError('La graduación del indicador tiene que ser mayor que cero')
  }
  if (gramos < 0n) {
    return -redondearAGraduacion(-gramos, graduacionGramos)
  }
  return ((gramos + graduacion / 2n) / graduacion) * graduacion
}
