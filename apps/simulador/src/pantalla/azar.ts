/**
 * Azar determinista de la pantalla emulada (R-57).
 *
 * El ruido del sensor, el lado hacia el que gira el celular y dónde cae el
 * reflejo del sol salen de una mezcla de la semilla con la posición del píxel.
 * Nada de `Math.random()` ni de la hora del reloj: la misma semilla y el mismo
 * texto dan la misma imagen byte por byte
 * ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 */

/** Hash FNV-1a de 32 bits sobre tres enteros: mismo trío, mismo número, en cualquier equipo. */
function mezclar(a: number, b: number, c: number): number {
  let valor = 0x811c9dc5
  for (const numero of [a, b, c]) {
    let resto = numero | 0
    /** Cuatro bytes por entero, para que cambiar el orden de a, b y c importe. */
    for (let byte = 0; byte < 4; byte += 1) {
      valor ^= resto & 0xff
      valor = Math.imul(valor, 0x01000193)
      resto >>>= 8
    }
  }
  return valor >>> 0
}

/** Número estable en `[0, 1)` a partir de la semilla y dos enteros. */
export function fraccionDe(semilla: number, a: number, b: number): number {
  return mezclar(semilla, a, b) / 4294967296
}

/** Número estable en `[0, 1)` a partir de la semilla y un texto. */
export function fraccionDeTexto(semilla: number, texto: string): number {
  let valor = 0x811c9dc5
  for (let indice = 0; indice < texto.length; indice += 1) {
    valor ^= texto.charCodeAt(indice)
    valor = Math.imul(valor, 0x01000193)
  }
  return mezclar(semilla, valor, texto.length) / 4294967296
}

/** El ruido del píxel `(x, y)`: en `[-1, 1)`. */
export function ruidoDePixel(semilla: number, x: number, y: number): number {
  return fraccionDe(semilla, x, y) * 2 - 1
}
