/**
 * Un "render de cámara" para las pruebas de R-69, sin GPU.
 *
 * En el navegador la cámara del celular es una `PerspectiveCamera` de Three.js
 * que dibuja el panel del indicador a un `WebGLRenderTarget`. Hacer eso en una
 * prueba pediría WebGL. Pero lo que dibuja es un plano con una textura vista por
 * una cámara, y eso es exactamente una homografía: la del cuadrado de la textura
 * al cuadrilátero de la foto. Este ayudante proyecta las esquinas del panel con
 * la misma matriz de vista por proyección que usa la cámara, arma esa homografía,
 * la invierte y muestrea la foto del emulador de pantalla (R-57) pixel por pixel.
 * Lo que sale es el cuadro RGBA que devolvería `readRenderTargetPixels`, con la
 * fila cero abajo, igual que WebGL.
 *
 * Reproduce también lo que hace la GPU con la cara del plano: si la cámara mira
 * el panel por detrás, la textura se ve **espejeada**, y el número espejeado no
 * es un número. Eso es justo lo que el lector tiene que rechazar.
 *
 * Lo único que la GPU hace y esto no es el filtrado fino y el antialiasing; el
 * lector tiene que aguantar los dos, y la prueba con las fallas de R-57 los cubre.
 */

import {
  aplicarMatriz,
  homografiaDeCuadradoA,
  invertirMatriz,
  type Matriz3,
} from '../src/pantalla/geometria.ts'
import type { Cuadrilatero3, Matriz4, Vec3 } from '../src/vista/camaras.ts'
import { ordenarEsquinasEnLaFoto, proyectarEnLaFoto } from '../src/vista/camaras.ts'
import type { ImagenEnGris } from '@rancho/captura'

/** El gris del fondo de la escena, por si el panel no cubre el cuadro entero. */
const GRIS_DEL_FONDO = 18

/**
 * Proyecta el panel con la cámara y dibuja la foto del emulador sobre el cuadro.
 *
 * Devuelve los bytes RGBA con la fila cero abajo, que es lo que da WebGL. Ese
 * arreglo se pasa tal cual a `grisesDeRGBA`.
 */
export function renderizarElPanel(
  foto: ImagenEnGris,
  esquinasDelPanel: Cuadrilatero3,
  matrizVistaProyeccion: Matriz4,
  ancho: number,
  alto: number,
): Uint8Array {
  const proyectadas = esquinasDelPanel.map((esquina) =>
    proyectarEnLaFoto(matrizVistaProyeccion, esquina, ancho, alto),
  )
  const c0 = proyectadas[0]
  const c1 = proyectadas[1]
  const c2 = proyectadas[2]
  const c3 = proyectadas[3]
  if (c0 == null || c1 == null || c2 == null || c3 == null) {
    throw new RangeError('El panel del indicador queda detrás de la cámara.')
  }

  /**
   * Si la cámara mira el panel por detrás, la textura sale espejeada: en la foto,
   * la esquina de arriba a la izquierda de la textura cae del lado derecho.
   */
  const espejada = (c1.x - c0.x) * (c3.y - c0.y) - (c1.y - c0.y) * (c3.x - c0.x) < 0

  /** El cuadrilátero en el orden de la foto, para que la homografía siempre sirva. */
  const enLaFoto = ordenarEsquinasEnLaFoto([c0, c1, c2, c3])
  const homografia = homografiaDeCuadradoA(enLaFoto)
  const fotoAlPanel = invertirMatriz(homografia)

  const rgba = new Uint8Array(ancho * alto * 4)
  for (let y = 0; y < alto; y += 1) {
    /** La fila cero de WebGL es la de abajo del cuadro. */
    const filaWebGL = alto - 1 - y
    for (let x = 0; x < ancho; x += 1) {
      const uv = aplicarMatriz(fotoAlPanel, { x: x + 0.5, y: y + 0.5 })
      const base = (filaWebGL * ancho + x) * 4
      const dentro = uv.x >= 0 && uv.x <= 1 && uv.y >= 0 && uv.y <= 1
      const u = espejada ? 1 - uv.x : uv.x
      const gris = dentro
        ? muestrear(foto, u * foto.ancho - 0.5, uv.y * foto.alto - 0.5)
        : GRIS_DEL_FONDO
      rgba[base] = gris
      rgba[base + 1] = gris
      rgba[base + 2] = gris
      rgba[base + 3] = 255
    }
  }
  return rgba
}

function muestrear(imagen: ImagenEnGris, x: number, y: number): number {
  const acotar = (valor: number, maximo: number): number => Math.min(maximo - 1, Math.max(0, valor))
  const x0 = acotar(Math.floor(x), imagen.ancho)
  const y0 = acotar(Math.floor(y), imagen.alto)
  const x1 = acotar(x0 + 1, imagen.ancho)
  const y1 = acotar(y0 + 1, imagen.alto)
  const fx = x - x0
  const fy = y - y0
  const arriba =
    (imagen.pixeles[y0 * imagen.ancho + x0] ?? 0) * (1 - fx) +
    (imagen.pixeles[y0 * imagen.ancho + x1] ?? 0) * fx
  const abajo =
    (imagen.pixeles[y1 * imagen.ancho + x0] ?? 0) * (1 - fx) +
    (imagen.pixeles[y1 * imagen.ancho + x1] ?? 0) * fx
  return arriba * (1 - fy) + abajo * fy
}

/** Las esquinas de un plano vertical, en el orden de su textura. */
export function esquinasDelPlano(centro: Vec3, ancho: number, alto: number): Cuadrilatero3 {
  const medioAncho = ancho / 2
  const medioAlto = alto / 2
  const punto = (lado: number, vertical: number): Vec3 => ({
    x: centro.x + medioAncho * lado,
    y: centro.y + medioAlto * vertical,
    z: centro.z,
  })
  return [punto(-1, 1), punto(1, 1), punto(1, -1), punto(-1, -1)]
}

/** La identidad del cuadrado unitario, por si hace falta en una prueba. */
export const CUADRADO_UNITARIO: Matriz3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]
