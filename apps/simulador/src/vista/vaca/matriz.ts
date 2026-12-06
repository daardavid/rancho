/**
 * Las matrices y los colores con los que se dibuja cada vaca (R-74).
 *
 * Aquí vive la cuenta que comparten las dos escenas —el calendario de R-51 y la
 * jornada de R-68— para colocar una vaca en el piso y para que su pelaje no
 * cambie de un cuadro a otro. Es pura y se prueba con Vitest.
 */

/** La escala de una instancia, eje por eje. */
export interface EscalaDeInstancia {
  readonly x: number
  readonly y: number
  readonly z: number
}

/** Escala uniforme, para las vacas que no se deforman por región. */
export function escalaUniforme(escala: number): EscalaDeInstancia {
  return { x: escala, y: escala, z: escala }
}

/**
 * Escribe en el arreglo de matrices de un `InstancedMesh` la vaca del instante.
 *
 * `giro` es sobre Y y la vaca mira hacia +X cuando es 0. La escala puede ser
 * distinta por eje: el cuerpo engorda con la condición corporal y las patas no
 * se estiran. Las pezuñas quedan en el piso porque el origen de la malla está a
 * ras de suelo.
 */
export function escribirMatrizDeInstancia(
  destino: Float32Array,
  indice: number,
  x: number,
  z: number,
  giro: number,
  escala: EscalaDeInstancia,
): void {
  const cos = Math.cos(giro)
  const sen = Math.sin(giro)
  const base = indice * 16
  /**
   * Matriz de 4×4 en orden por columnas, que es como la guarda three: rotación
   * en Y multiplicada por la escala de cada eje, y la traslación al final.
   */
  destino[base + 0] = cos * escala.x
  destino[base + 1] = 0
  destino[base + 2] = -sen * escala.x
  destino[base + 3] = 0
  destino[base + 4] = 0
  destino[base + 5] = escala.y
  destino[base + 6] = 0
  destino[base + 7] = 0
  destino[base + 8] = sen * escala.z
  destino[base + 9] = 0
  destino[base + 10] = cos * escala.z
  destino[base + 11] = 0
  destino[base + 12] = x
  destino[base + 13] = 0
  destino[base + 14] = z
  destino[base + 15] = 1
}

/**
 * Lee de la matriz de una instancia la traslación y la escala en X y Z.
 *
 * Lo usa el raycaster de la vista y las pruebas: un toque en la vaca necesita
 * saber dónde quedó de verdad, no dónde se creía.
 */
export function leerInstancia(
  matriz: Float32Array,
  indice: number,
): { readonly x: number; readonly z: number; readonly escalaX: number; readonly escalaY: number } {
  const base = indice * 16
  const x = matriz[base + 12] ?? 0
  const z = matriz[base + 14] ?? 0
  const escalaY = matriz[base + 5] ?? 1
  const escalaX = Math.hypot(matriz[base + 0] ?? 1, matriz[base + 2] ?? 0)
  return { x, z, escalaX, escalaY }
}

/**
 * Un color de instancia válido de 24 bits.
 *
 * `setColorAt` multiplica el color del material, así que aquí solo se acota: el
 * pelaje ya viene elegido por animal y no se mezcla con nada más.
 */
export function colorDeInstancia(hex: number): number {
  if (!Number.isFinite(hex)) {
    return 0x8d5b3d
  }
  return Math.floor(hex) & 0xffffff
}
