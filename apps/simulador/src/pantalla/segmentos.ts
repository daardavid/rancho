/**
 * Geometría de los dígitos de 7 segmentos (R-57).
 *
 * Un segmento es un hexágono de puntas: dos lados largos y dos cortos que se
 * juntan en punta, como las barras de un LED de verdad. El punto decimal es un
 * círculo pequeño en la esquina inferior derecha de la celda, fuera del cuerpo
 * del dígito, como lo pone un indicador comercial.
 *
 * Todo se calcula en píxeles del espacio de la escena (900 × 340); quien dibuja
 * solo escala. Así la verdad de la imagen y los pixeles salen de la misma
 * cuenta.
 */

import { centroDePoligono, type Rectangulo } from './geometria.ts'
import { SEGMENTOS, type Glifo, type PiezaDeCelda, type Punto, type Segmento } from './tipos.ts'

/** Qué segmentos enciende cada glifo. El vacío no enciende ninguno. */
export const SEGMENTOS_POR_GLIFO: Readonly<Record<Glifo, readonly Segmento[]>> = Object.freeze({
  '0': ['a', 'b', 'c', 'd', 'e', 'f'],
  '1': ['b', 'c'],
  '2': ['a', 'b', 'g', 'e', 'd'],
  '3': ['a', 'b', 'g', 'c', 'd'],
  '4': ['f', 'g', 'b', 'c'],
  '5': ['a', 'f', 'g', 'c', 'd'],
  '6': ['a', 'f', 'g', 'e', 'c', 'd'],
  '7': ['a', 'b', 'c'],
  '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  '9': ['a', 'b', 'c', 'd', 'f', 'g'],
  menos: ['g'],
  vacio: [],
})

/** Las piezas que puede encender una celda, en el orden en que se dibujan. */
export const PIEZAS_DE_CELDA: readonly PiezaDeCelda[] = [...SEGMENTOS, 'punto']

/** Si un glifo enciende un segmento. */
export function glifoEnciende(glifo: Glifo, segmento: Segmento): boolean {
  return SEGMENTOS_POR_GLIFO[glifo].includes(segmento)
}

/** Las formas de una celda, en píxeles de la escena. */
export type FormasDeCelda = {
  readonly segmentos: Readonly<Record<Segmento, readonly Punto[]>>
  readonly punto: readonly Punto[]
}

const VERTICES_DEL_CIRCULO = 16

/** Cuánto del ancho de la celda se aparta a la derecha para el punto decimal. */
function margenDelPunto(espesor: number): number {
  return espesor * 0.85
}

/** Hexágono horizontal de puntas: dos lados largos y punta a la izquierda y a la derecha. */
function barraHorizontal(x0: number, x1: number, y0: number, y1: number): readonly Punto[] {
  const medio = (y0 + y1) / 2
  const punta = (y1 - y0) / 2
  return [
    { x: x0 + punta, y: y0 },
    { x: x1 - punta, y: y0 },
    { x: x1, y: medio },
    { x: x1 - punta, y: y1 },
    { x: x0 + punta, y: y1 },
    { x: x0, y: medio },
  ]
}

/** Hexágono vertical de puntas: la misma barra girada un cuarto de vuelta. */
function barraVertical(x0: number, x1: number, y0: number, y1: number): readonly Punto[] {
  const medio = (x0 + x1) / 2
  const punta = (x1 - x0) / 2
  return [
    { x: x0, y: y0 + punta },
    { x: medio, y: y0 },
    { x: x1, y: y0 + punta },
    { x: x1, y: y1 - punta },
    { x: medio, y: y1 },
    { x: x0, y: y1 - punta },
  ]
}

function circulo(centro: Punto, radio: number): readonly Punto[] {
  const puntos: Punto[] = []
  for (let indice = 0; indice < VERTICES_DEL_CIRCULO; indice += 1) {
    const angulo = (indice / VERTICES_DEL_CIRCULO) * Math.PI * 2
    puntos.push({
      x: centro.x + Math.cos(angulo) * radio,
      y: centro.y + Math.sin(angulo) * radio,
    })
  }
  return puntos
}

/**
 * Las siete barras y el punto de una celda. Las coordenadas salen en píxeles de
 * la escena, ya trasladadas a la posición de la celda.
 */
export function formasDeCelda(celda: Rectangulo, espesor: number): FormasDeCelda {
  const margen = margenDelPunto(espesor)
  const ancho = celda.ancho - margen
  const alto = celda.alto
  const hueco = espesor * 0.35
  const izquierda = celda.x
  const arriba = celda.y

  const mover = (puntos: readonly Punto[]): readonly Punto[] =>
    puntos.map((punto) => ({ x: punto.x + izquierda, y: punto.y + arriba }))

  const medioArriba = (alto - espesor) / 2
  const medioAbajo = (alto + espesor) / 2

  return {
    segmentos: {
      a: mover(barraHorizontal(espesor * 0.75, ancho - espesor * 0.75, 0, espesor)),
      g: mover(
        barraHorizontal(espesor * 0.75, ancho - espesor * 0.75, medioArriba, medioAbajo),
      ),
      d: mover(
        barraHorizontal(espesor * 0.75, ancho - espesor * 0.75, alto - espesor, alto),
      ),
      f: mover(barraVertical(0, espesor, espesor + hueco, medioArriba - hueco)),
      b: mover(barraVertical(ancho - espesor, ancho, espesor + hueco, medioArriba - hueco)),
      e: mover(barraVertical(0, espesor, medioAbajo + hueco, alto - espesor - hueco)),
      c: mover(
        barraVertical(ancho - espesor, ancho, medioAbajo + hueco, alto - espesor - hueco),
      ),
    },
    punto: mover(
      circulo(
        { x: ancho + margen / 2, y: alto - espesor * 0.55 },
        margen * 0.3,
      ),
    ),
  }
}

/** La forma de una pieza concreta de la celda. */
export function formaDePieza(
  formas: FormasDeCelda,
  pieza: PiezaDeCelda,
): readonly Punto[] {
  return pieza === 'punto' ? formas.punto : formas.segmentos[pieza]
}

/** El centro de una pieza de la celda: un punto cómodo para muestrear la imagen. */
export function centroDePieza(formas: FormasDeCelda, pieza: PiezaDeCelda): Punto {
  return centroDePoligono(formaDePieza(formas, pieza))
}
