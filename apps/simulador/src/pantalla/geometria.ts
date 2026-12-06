/**
 * Geometría de la pantalla emulada (R-57): puntos en polígonos, homografías y
 * rectángulos. Nada de esto dibuja; solo dice dónde cae cada cosa, para que la
 * verdad de la imagen —la región de la pantalla— salga de la misma cuenta que
 * los pixeles.
 */

import type { Punto, Poligono } from './tipos.ts'

/** Un rectángulo alineado con los ejes, en píxeles. */
export type Rectangulo = {
  readonly x: number
  readonly y: number
  readonly ancho: number
  readonly alto: number
}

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

/** Prueba de punto en polígono por conteo de cruces (regla par-impar). */
export function puntoEnPoligono(punto: Punto, vertices: readonly Punto[]): boolean {
  let dentro = false
  let anterior = vertices.length - 1

  for (let indice = 0; indice < vertices.length; indice += 1) {
    const actual = vertices[indice]
    const previo = vertices[anterior]
    anterior = indice
    if (actual === undefined || previo === undefined) {
      continue
    }

    const cruza = actual.y > punto.y !== previo.y > punto.y
    if (!cruza) {
      continue
    }

    const cruceX = actual.x + ((punto.y - actual.y) * (previo.x - actual.x)) / (previo.y - actual.y)
    if (punto.x < cruceX) {
      dentro = !dentro
    }
  }

  return dentro
}

/** El promedio de los vértices: un punto cómodo para muestrear el centro de una figura. */
export function centroDePoligono(vertices: readonly Punto[]): Punto {
  if (vertices.length === 0) {
    throw new RangeError('Un polígono sin vértices no tiene centro.')
  }
  let sumaX = 0
  let sumaY = 0
  for (const vertice of vertices) {
    sumaX += vertice.x
    sumaY += vertice.y
  }
  return { x: sumaX / vertices.length, y: sumaY / vertices.length }
}

/** Las cuatro esquinas de un rectángulo, en el orden de `Poligono`. */
export function esquinasDeRectangulo(rectangulo: Rectangulo): Poligono {
  const { x, y, ancho, alto } = rectangulo
  return [
    { x, y },
    { x: x + ancho, y },
    { x: x + ancho, y: y + alto },
    { x, y: y + alto },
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

/**
 * La homografía que lleva el cuadrado unitario `(0,0) (1,0) (1,1) (0,1)` al
 * cuadrilátero dado. Es la que describe la cámara: la pantalla es el cuadrado y
 * la foto es el cuadrilátero.
 */
export function homografiaDeCuadradoA(cuadrilatero: Poligono): Matriz3 {
  const [p0, p1, p2, p3] = cuadrilatero

  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const sx = p0.x - p1.x + p2.x - p3.x
  const sy = p0.y - p1.y + p2.y - p3.y

  if (sx === 0 && sy === 0) {
    /** Sin perspectiva: queda afín y no hace falta el término de profundidad. */
    return [
      p1.x - p0.x,
      p3.x - p0.x,
      p0.x,
      p1.y - p0.y,
      p3.y - p0.y,
      p0.y,
      0,
      0,
      1,
    ]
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

/** La inversa de una matriz 3×3. La homografía de la cámara siempre la tiene. */
export function invertirMatriz(matriz: Matriz3): Matriz3 {
  const [a, b, c, d, e, f, g, h, i] = matriz

  const determinante = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  if (determinante === 0) {
    throw new RangeError('La matriz no se puede invertir: su determinante es cero.')
  }

  const inverso = 1 / determinante
  return [
    (e * i - f * h) * inverso,
    (c * h - b * i) * inverso,
    (b * f - c * e) * inverso,
    (f * g - d * i) * inverso,
    (a * i - c * g) * inverso,
    (c * d - a * f) * inverso,
    (d * h - e * g) * inverso,
    (b * g - a * h) * inverso,
    (a * e - b * d) * inverso,
  ]
}

/** La caja que encierra un conjunto de puntos. */
export function cajaDePuntos(puntos: readonly Punto[]): Rectangulo {
  if (puntos.length === 0) {
    throw new RangeError('No hay puntos para encerrar.')
  }
  let minimoX = Number.POSITIVE_INFINITY
  let minimoY = Number.POSITIVE_INFINITY
  let maximoX = Number.NEGATIVE_INFINITY
  let maximoY = Number.NEGATIVE_INFINITY

  for (const punto of puntos) {
    minimoX = Math.min(minimoX, punto.x)
    minimoY = Math.min(minimoY, punto.y)
    maximoX = Math.max(maximoX, punto.x)
    maximoY = Math.max(maximoY, punto.y)
  }

  return { x: minimoX, y: minimoY, ancho: maximoX - minimoX, alto: maximoY - minimoY }
}

/** Redondea un punto a píxeles enteros, sin salirse de la imagen. */
export function redondearAPixel(punto: Punto): Punto {
  return { x: Math.round(punto.x), y: Math.round(punto.y) }
}
