/**
 * Texto de una pantalla de 6 dígitos de 7 segmentos (R-57).
 *
 * Acepta lo que un indicador de peso puede mostrar: hasta seis posiciones, cada
 * una un dígito o vacía, un menos adelante y puntos decimales donde queden
 * (el aparato no muestra dos puntos seguidos). Las posiciones se alinean a la
 * derecha, como en un indicador real: `"352.4"` ocupa las cuatro celdas de la
 * derecha y deja vacías las dos de la izquierda.
 *
 * Un texto que el aparato no podría mostrar —letras, más de seis dígitos, dos
 * puntos, un menos en medio— se rechaza. El emulador no inventa una pantalla que
 * la báscula no existe.
 */

import type { CeldaDeTexto, Glifo } from './tipos'

/** Cuántas posiciones tiene la pantalla del indicador. */
export const DIGITOS_DE_PANTALLA = 6

const GLIFOS_DE_DIGITO = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'])

/** El error de un texto que la pantalla no podría mostrar. */
export class TextoDePantallaInvalidoError extends RangeError {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'TextoDePantallaInvalidoError'
  }
}

/**
 * Reparte el texto en celdas, de izquierda a derecha, y regresa cuántas quedaron
 * ocupadas contando desde la derecha (lo que necesita la alineación).
 */
export function celdasDeTexto(texto: string): readonly CeldaDeTexto[] {
  if (!/^-?[0-9]*(\.[0-9]+)?$/.test(texto) || texto === '' || texto === '-' || texto === '.') {
    throw new TextoDePantallaInvalidoError(
      `«${texto}» no es lo que un indicador de peso podría mostrar: dígitos, un menos adelante y punto decimal.`,
    )
  }

  const celdas: { glifo: Glifo; punto: boolean }[] = []

  for (const caracter of texto) {
    if (caracter === '-') {
      celdas.push({ glifo: 'menos', punto: false })
    } else if (caracter === '.') {
      const ultima = celdas[celdas.length - 1]
      if (ultima === undefined) {
        throw new TextoDePantallaInvalidoError(`«${texto}» empieza con un punto.`)
      }
      if (ultima.punto) {
        throw new TextoDePantallaInvalidoError(`«${texto}» tiene dos puntos seguidos.`)
      }
      ultima.punto = true
    } else if (GLIFOS_DE_DIGITO.has(caracter)) {
      celdas.push({ glifo: caracter as Glifo, punto: false })
    } else {
      throw new TextoDePantallaInvalidoError(`«${caracter}» no cabe en un indicador de 7 segmentos.`)
    }
  }

  const ocupadas = celdas.filter((celda) => celda.glifo !== 'vacio').length
  if (ocupadas > DIGITOS_DE_PANTALLA) {
    throw new TextoDePantallaInvalidoError(
      `«${texto}» ocupa ${ocupadas} posiciones y el indicador solo tiene ${DIGITOS_DE_PANTALLA}.`,
    )
  }

  return celdas
}

/**
 * Las seis celdas de la pantalla con el texto alineado a la derecha. Las de la
 * izquierda que sobran quedan vacías (apagadas).
 */
export function celdasAlineadas(texto: string): readonly CeldaDeTexto[] {
  const celdas = celdasDeTexto(texto)
  const vacias: CeldaDeTexto[] = Array.from(
    { length: DIGITOS_DE_PANTALLA - celdas.length },
    () => ({ glifo: 'vacio', punto: false }),
  )
  return [...vacias, ...celdas]
}

/** El texto normalizado tal como se vería: sin ceros a la izquierda inventados. */
export function normalizarTexto(texto: string): string {
  return celdasDeTexto(texto)
    .map((celda) => {
      const glifo = celda.glifo === 'menos' ? '-' : celda.glifo === 'vacio' ? '' : celda.glifo
      return `${glifo}${celda.punto ? '.' : ''}`
    })
    .join('')
}
