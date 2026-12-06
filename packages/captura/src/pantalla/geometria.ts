import { grisEn, type ImagenEnGris } from './imagen'

/**
 * La geometría mínima para enderezar la región de la pantalla.
 *
 * La calibración da las cuatro esquinas de la zona de los dígitos en la foto.
 * Con ellas se arma la homografía que lleva el cuadrado unitario a esa zona y
 * se muestrea la foto como si el celular estuviera de frente: así el giro y la
 * perspectiva del soporte dejan de estorbar.
 */

export type Punto = { readonly x: number; readonly y: number }

/**
 * Cuatro esquinas en orden, empezando por la de arriba a la izquierda y
 * siguiendo el sentido de las manecillas: arriba-izquierda, arriba-derecha,
 * abajo-derecha, abajo-izquierda.
 */
export type Cuadrilatero = readonly [Punto, Punto, Punto, Punto]

/**
 * Matriz 3×3 en orden de renglones:
 * `[a b c; d e f; g h i]`, aplicada a `(x, y, 1)` en coordenadas homogéneas.
 */
export type Matriz3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
]

/**
 * La homografía que lleva el cuadrado unitario `(0,0) (1,0) (1,1) (0,1)` al
 * cuadrilátero dado.
 */
export function homografiaDeCuadradoA(cuadrilatero: Cuadrilatero): Matriz3 {
  const [p0, p1, p2, p3] = cuadrilatero

  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const sx = p0.x - p1.x + p2.x - p3.x
  const sy = p0.y - p1.y + p2.y - p3.y

  if (sx === 0 && sy === 0) {
    /** Sin perspectiva: la transformación es afín y no hace falta el término de profundidad. */
    return [p1.x - p0.x, p3.x - p0.x, p0.x, p1.y - p0.y, p3.y - p0.y, p0.y, 0, 0, 1]
  }

  const denominador = dx1 * dy2 - dx2 * dy1
  if (denominador === 0) {
    throw new RangeError('El cuadrilátero está degenerado: dos esquinas se enciman.')
  }

  const g = (sx * dy2 - dx2 * sy) / denominador
  const h = (dx1 * sy - sx * dy1) / denominador

  return [
    p1.x - p0.x + g * p1.x,
    p3.x - p0.x + h * p3.x,
    p0.x,
    p1.y - p0.y + g * p1.y,
    p3.y - p0.y + h * p3.y,
    p0.y,
    g,
    h,
    1,
  ]
}

/** Aplica una matriz homogénea a un punto (divide entre la tercera coordenada). */
export function aplicarMatriz(matriz: Matriz3, punto: Punto): Punto {
  const w = matriz[6] * punto.x + matriz[7] * punto.y + matriz[8]
  if (w === 0) {
    throw new RangeError('La homografía manda el punto al infinito.')
  }
  return {
    x: (matriz[0] * punto.x + matriz[1] * punto.y + matriz[2]) / w,
    y: (matriz[3] * punto.x + matriz[4] * punto.y + matriz[5]) / w,
  }
}

/** El área con signo del cuadrilátero; cero es una región que no encierra nada. */
export function areaDelCuadrilatero(cuadrilatero: Cuadrilatero): number {
  const [p0, p1, p2, p3] = cuadrilatero
  return (
    (p0.x * p1.y -
      p1.x * p0.y +
      (p1.x * p2.y - p2.x * p1.y) +
      (p2.x * p3.y - p3.x * p2.y) +
      (p3.x * p0.y - p0.x * p3.y)) /
    2
  )
}

/** Si las cuatro esquinas forman un cuadrilátero convexo, sin picos hacia adentro. */
export function esConvexo(cuadrilatero: Cuadrilatero): boolean {
  let signo = 0
  for (let indice = 0; indice < 4; indice += 1) {
    const a = cuadrilatero[indice]
    const b = cuadrilatero[(indice + 1) % 4]
    const c = cuadrilatero[(indice + 2) % 4]
    if (a === undefined || b === undefined || c === undefined) {
      return false
    }
    const cruz = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (cruz === 0) {
      return false
    }
    const actual = cruz > 0 ? 1 : -1
    if (signo === 0) {
      signo = actual
    } else if (signo !== actual) {
      return false
    }
  }
  return true
}

/**
 * El gris del punto `(x, y)` de la foto, interpolado entre los cuatro píxeles
 * que lo rodean. Fuera de la foto se recorta al borde.
 */
export function muestrearBilineal(imagen: ImagenEnGris, punto: Punto): number {
  const x = Math.min(imagen.ancho - 1, Math.max(0, punto.x))
  const y = Math.min(imagen.alto - 1, Math.max(0, punto.y))
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(imagen.ancho - 1, x0 + 1)
  const y1 = Math.min(imagen.alto - 1, y0 + 1)
  const fx = x - x0
  const fy = y - y0

  const arriba = grisEn(imagen, x0, y0) * (1 - fx) + grisEn(imagen, x1, y0) * fx
  const abajo = grisEn(imagen, x0, y1) * (1 - fx) + grisEn(imagen, x1, y1) * fx
  return arriba * (1 - fy) + abajo * fy
}
