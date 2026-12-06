/**
 * Decidir si un gesto fue un toque o un arrastre (R-65).
 *
 * La cámara se gira arrastrando; tocar una vaca abre su ficha. Las dos cosas
 * empiezan con el mismo `pointerdown`, así que la diferencia se decide al
 * soltar: un toque es corto en distancia y en tiempo. Es lógica pura, sin DOM,
 * para poder probar que un clic elige y un arrastre no.
 */

/** Dónde estaba el puntero y a qué hora, en milisegundos. */
export interface PuntoDeToque {
  readonly x: number
  readonly y: number
  readonly tiempo: number
}

/** Cuánto puede moverse el dedo o el ratón sin que cuente como arrastre. */
export const DISTANCIA_MAXIMA_TOQUE_PX = 10

/** Cuánto puede durar el toque antes de tratarse como presión larga. */
export const DURACION_MAXIMA_TOQUE_MS = 600

export interface UmbralDeToque {
  readonly distanciaMaximaPx?: number
  readonly duracionMaximaMs?: number
}

/**
 * `true` si el gesto fue un toque: el puntero se movió poco y duró poco.
 *
 * Un arrastre que gira la cámara termina lejos del punto donde empezó, así que
 * devuelve `false`. La cámara con `enableDamping` sigue moviéndose después de
 * soltar, pero eso no cuenta: se mide el gesto del dedo o del ratón, no la
 * cámara.
 */
export function esToque(
  inicio: PuntoDeToque,
  fin: PuntoDeToque,
  umbral: UmbralDeToque = {},
): boolean {
  const duracion = fin.tiempo - inicio.tiempo
  if (duracion < 0) {
    return false
  }
  const distancia = Math.hypot(fin.x - inicio.x, fin.y - inicio.y)
  const distanciaMaxima = umbral.distanciaMaximaPx ?? DISTANCIA_MAXIMA_TOQUE_PX
  const duracionMaxima = umbral.duracionMaximaMs ?? DURACION_MAXIMA_TOQUE_MS
  return distancia <= distanciaMaxima && duracion <= duracionMaxima
}
